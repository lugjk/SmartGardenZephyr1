#include <zephyr/kernel.h>
#include <zephyr/device.h>
#include <zephyr/devicetree.h>
#include <zephyr/drivers/gpio.h>
#include <zephyr/drivers/adc.h>
#include <zephyr/drivers/sensor.h>
#include <zephyr/sys/printk.h>
#include <stdio.h>
#include <stdlib.h>

#include "lcd1602_i2c.h"
#include "ws2812_gpio.h"

#define SOIL_RAW_DRY          3600
#define SOIL_RAW_WET          1400

#define SOIL_PUMP_ON_PCT      40
#define SOIL_PUMP_OFF_PCT     55
#define TEMP_RELAY_ON_C       32
#define TEMP_RELAY_OFF_C      30

#define RGB_LED_COUNT         4

static const struct device *const dht20_dev = DEVICE_DT_GET(DT_NODELABEL(dht20));
static const struct device *const i2c_dev   = DEVICE_DT_GET(DT_ALIAS(lcd_i2c));
static const struct adc_dt_spec soil_adc    = ADC_DT_SPEC_GET_BY_IDX(DT_PATH(zephyr_user), 0);

static const struct gpio_dt_spec pump_gpio  = GPIO_DT_SPEC_GET(DT_ALIAS(pump_switch), gpios);
static const struct gpio_dt_spec relay_gpio = GPIO_DT_SPEC_GET(DT_ALIAS(relay_switch), gpios);
static const struct gpio_dt_spec rgb_gpio   = GPIO_DT_SPEC_GET(DT_ALIAS(rgb_led), gpios);

static int raw_to_soil_percent(int32_t raw)
{
    if (raw < 0) {
        raw = 0;
    }
    if (raw >= SOIL_RAW_DRY) {
        return 0;
    }
    if (raw <= SOIL_RAW_WET) {
        return 100;
    }
    return (int)(((SOIL_RAW_DRY - raw) * 100) / (SOIL_RAW_DRY - SOIL_RAW_WET));
}

int main(void)
{
    int ret;
    bool pump_on = false;
    bool relay_on = false;
    bool lcd_ok = false;

    printk("\n=== Smart Garden Zephyr RTOS ===\n");

    if (!gpio_is_ready_dt(&pump_gpio) || !gpio_is_ready_dt(&relay_gpio)) {
        printk("Loi: GPIO bom/relay chua san sang\n");
        return 0;
    }
    gpio_pin_configure_dt(&pump_gpio, GPIO_OUTPUT_INACTIVE);
    gpio_pin_configure_dt(&relay_gpio, GPIO_OUTPUT_INACTIVE);

    ret = ws2812_init(&rgb_gpio);
    if (ret < 0) {
        printk("Canh bao: RGB init loi (%d)\n", ret);
    } else {
        ws2812_fill(0, 20, 0, RGB_LED_COUNT);
    }

    if (!adc_is_ready_dt(&soil_adc)) {
        printk("Loi: ADC chua san sang\n");
        return 0;
    }
    ret = adc_channel_setup_dt(&soil_adc);
    if (ret < 0) {
        printk("Loi: Cau hinh ADC (%d)\n", ret);
        return 0;
    }

    if (lcd1602_init(i2c_dev) == 0) {
        lcd_ok = true;
        lcd1602_set_cursor(0, 0);
        lcd1602_print("Smart Garden    ");
        lcd1602_set_cursor(1, 0);
        lcd1602_print("Initializing... ");
    } else {
        printk("Canh bao: Khong tim thay LCD I2C (0x27/0x3F)\n");
    }

    bool dht_ok = device_is_ready(dht20_dev);
    if (!dht_ok) {
        printk("Canh bao: DHT20 chua san sang\n");
    }

    k_msleep(1000);

    int16_t adc_buf = 0;
    struct adc_sequence seq = {
        .buffer = &adc_buf,
        .buffer_size = sizeof(adc_buf),
    };

    while (1) {
        struct sensor_value temp = {0}, hum = {0};
        int soil_pct = 0;

        if (dht_ok && sensor_sample_fetch(dht20_dev) == 0) {
            sensor_channel_get(dht20_dev, SENSOR_CHAN_AMBIENT_TEMP, &temp);
            sensor_channel_get(dht20_dev, SENSOR_CHAN_HUMIDITY, &hum);
        } else {
            printk("Loi doc DHT20\n");
        }

        adc_sequence_init_dt(&soil_adc, &seq);
        if (adc_read(soil_adc.dev, &seq) == 0) {
            soil_pct = raw_to_soil_percent(adc_buf);
        }

        if (!pump_on && soil_pct < SOIL_PUMP_ON_PCT) {
            pump_on = true;
        } else if (pump_on && soil_pct >= SOIL_PUMP_OFF_PCT) {
            pump_on = false;
        }
        gpio_pin_set_dt(&pump_gpio, pump_on ? 1 : 0);

        if (!relay_on && temp.val1 >= TEMP_RELAY_ON_C) {
            relay_on = true;
        } else if (relay_on && temp.val1 <= TEMP_RELAY_OFF_C) {
            relay_on = false;
        }
        gpio_pin_set_dt(&relay_gpio, relay_on ? 1 : 0);

        if (pump_on) {
            ws2812_fill(0, 0, 40, RGB_LED_COUNT);
        } else if (relay_on) {
            ws2812_fill(45, 10, 0, RGB_LED_COUNT);
        } else {
            ws2812_fill(0, 30, 0, RGB_LED_COUNT);
        }

        int t_dec = abs(temp.val2) / 100000;
        int h_dec = abs(hum.val2) / 100000;

        printk("Temp:%d.%dC | Hum:%d.%d%% | Soil:%d%% (raw=%d) | Pump:%s | Relay:%s\n",
               temp.val1, t_dec, hum.val1, h_dec, soil_pct, adc_buf,
               pump_on ? "ON" : "OFF", relay_on ? "ON" : "OFF");

        if (lcd_ok) {
            char tmp1[32], tmp2[32];
            char line1[17], line2[17];

            snprintf(tmp1, sizeof(tmp1), "T:%d.%dC H:%d.%d%%", temp.val1, t_dec, hum.val1, h_dec);
            snprintf(tmp2, sizeof(tmp2), "S:%d%% P:%s R:%s", soil_pct, pump_on ? "1" : "0", relay_on ? "1" : "0");
            snprintf(line1, sizeof(line1), "%-16.16s", tmp1);
            snprintf(line2, sizeof(line2), "%-16.16s", tmp2);

            lcd1602_set_cursor(0, 0);
            lcd1602_print(line1);
            lcd1602_set_cursor(1, 0);
            lcd1602_print(line2);
        }

        k_sleep(K_SECONDS(2));
    }

    return 0;
}
