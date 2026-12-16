import JSZip from 'jszip';

export type BoardTarget = 'nucleo_f103rb' | 'stm32_min_dev';

export interface ProjectConfig {
  boardTarget: BoardTarget;
  soilRawDry: number;
  soilRawWet: number;
  soilPumpOnPct: number;
  soilPumpOffPct: number;
  tempRelayOnC: number;
  tempRelayOffC: number;
  rgbLedCount: number;
}

export const DEFAULT_CONFIG: ProjectConfig = {
  boardTarget: 'nucleo_f103rb',
  soilRawDry: 3600,
  soilRawWet: 1400,
  soilPumpOnPct: 40,
  soilPumpOffPct: 55,
  tempRelayOnC: 32,
  tempRelayOffC: 30,
  rgbLedCount: 4,
};

export interface ProjectFile {
  path: string;
  language: 'cmake' | 'ini' | 'dts' | 'c' | 'markdown';
  description: string;
  content: string;
}

export interface WiringDevice {
  id: number;
  device: string;
  shieldPort: string;
  stm32Pin: string;
  busOrMode: string;
  notes: string;
}

export const WIRING_MAP: WiringDevice[] = [
  {
    id: 1,
    device: 'Cảm biến DHT20',
    shieldPort: 'I2C #1 (Đỏ)',
    stm32Pin: 'PB8 (SCL) / PB9 (SDA)',
    busOrMode: 'I2C1 · 0x38',
    notes: 'Đọc nhiệt độ và độ ẩm không khí qua Zephyr sensor API',
  },
  {
    id: 2,
    device: 'Màn hình LCD 16x2 I2C',
    shieldPort: 'I2C #2 (Đỏ)',
    stm32Pin: 'PB8 (SCL) / PB9 (SDA)',
    busOrMode: 'I2C1 · 0x27 / 0x3F',
    notes: 'Tự dò địa chỉ PCF8574, hiển thị nhiệt độ, độ ẩm, bơm & relay',
  },
  {
    id: 3,
    device: 'Cảm biến độ ẩm đất',
    shieldPort: 'A0 (Vàng)',
    stm32Pin: 'PA0 (ADC1_IN0)',
    busOrMode: 'ADC 12-bit (0..4095)',
    notes: 'Gạt công tắc Shield sang 3V3 để bảo vệ chân ADC STM32F103',
  },
  {
    id: 4,
    device: 'Công tắc USB (Bơm nước)',
    shieldPort: 'D3-D4 (Trắng)',
    stm32Pin: 'PB3 (D3)',
    busOrMode: 'GPIO Output · Active HIGH',
    notes: 'Tự bật khi độ ẩm đất thấp hơn ngưỡng bật bơm',
  },
  {
    id: 5,
    device: 'Công tắc Relay',
    shieldPort: 'D5-D6 (Trắng)',
    stm32Pin: 'PB4 (D5)',
    busOrMode: 'GPIO Output · Active HIGH',
    notes: 'Tự bật khi nhiệt độ vượt ngưỡng cấu hình',
  },
  {
    id: 6,
    device: 'Đèn LED màu RGB (WS2812)',
    shieldPort: 'D7-D8 (Trắng)',
    stm32Pin: 'PA8 (D7)',
    busOrMode: '1-Wire WS2812 (DWT)',
    notes: 'Xanh dương: đang bơm · Cam đỏ: quá nhiệt · Xanh lá: ổn định',
  },
];

export function generateProjectFiles(cfg: ProjectConfig): ProjectFile[] {
  const cmake = `cmake_minimum_required(VERSION 3.20.0)
find_package(Zephyr REQUIRED HINTS $ENV{ZEPHYR_BASE})
project(smart_garden)

target_sources(app PRIVATE
    src/main.c
    src/lcd1602_i2c.c
    src/ws2812_gpio.c
)
`;

  const prjConf = `# Serial Console & Logging
CONFIG_SERIAL=y
CONFIG_CONSOLE=y
CONFIG_UART_CONSOLE=y
CONFIG_PRINTK=y
CONFIG_LOG=y
CONFIG_LOG_DEFAULT_LEVEL=3

# Peripherals
CONFIG_GPIO=y
CONFIG_ADC=y
CONFIG_I2C=y

# Sensor DHT20
CONFIG_SENSOR=y
CONFIG_DHT20=y
`;

  const nucleoOverlay = `/ {
    zephyr,user {
        io-channels = <&adc1 0>;
    };

    aliases {
        pump-switch = &pump_node;
        relay-switch = &relay_node;
        rgb-led = &rgb_node;
        lcd-i2c = &i2c1;
    };

    smart_garden_outputs {
        compatible = "gpio-leds";
        pump_node: pump {
            gpios = <&gpiob 3 GPIO_ACTIVE_HIGH>;
            label = "USB Water Pump (D3)";
        };
        relay_node: relay {
            gpios = <&gpiob 4 GPIO_ACTIVE_HIGH>;
            label = "Relay Switch (D5)";
        };
        rgb_node: rgb {
            gpios = <&gpioa 8 GPIO_ACTIVE_HIGH>;
            label = "WS2812 RGB LED (D7)";
        };
    };
};

/* Free PB3 and PB4 from JTAG while preserving SWD (PA13/PA14) */
&pinctrl {
    swj-cfg = "jtag-disable";
};

&i2c1 {
    status = "okay";
    clock-frequency = <I2C_BITRATE_STANDARD>;

    dht20: dht20@38 {
        compatible = "aosong,dht20";
        reg = <0x38>;
        status = "okay";
    };
};

&adc1 {
    status = "okay";
    pinctrl-0 = <&adc1_in0_pa0>;
    pinctrl-names = "default";
    #address-cells = <1>;
    #size-cells = <0>;

    channel@0 {
        reg = <0>;
        zephyr,gain = "ADC_GAIN_1";
        zephyr,reference = "ADC_REF_INTERNAL";
        zephyr,acquisition-time = <ADC_ACQ_TIME_DEFAULT>;
        zephyr,resolution = <12>;
    };
};
`;

  const minDevOverlay = `/ {
    zephyr,user {
        io-channels = <&adc1 0>;
    };

    aliases {
        pump-switch = &pump_node;
        relay-switch = &relay_node;
        rgb-led = &rgb_node;
        lcd-i2c = &i2c1;
    };

    smart_garden_outputs {
        compatible = "gpio-leds";
        pump_node: pump {
            gpios = <&gpiob 3 GPIO_ACTIVE_HIGH>;
            label = "USB Water Pump (D3)";
        };
        relay_node: relay {
            gpios = <&gpiob 4 GPIO_ACTIVE_HIGH>;
            label = "Relay Switch (D5)";
        };
        rgb_node: rgb {
            gpios = <&gpioa 8 GPIO_ACTIVE_HIGH>;
            label = "WS2812 RGB LED (D7)";
        };
    };
};

&pinctrl {
    swj-cfg = "jtag-disable";
};

&i2c1 {
    status = "okay";
    pinctrl-0 = <&i2c1_scl_pb8 &i2c1_sda_pb9>;
    pinctrl-names = "default";
    clock-frequency = <I2C_BITRATE_STANDARD>;

    dht20: dht20@38 {
        compatible = "aosong,dht20";
        reg = <0x38>;
        status = "okay";
    };
};

&adc1 {
    status = "okay";
    pinctrl-0 = <&adc1_in0_pa0>;
    pinctrl-names = "default";
    #address-cells = <1>;
    #size-cells = <0>;

    channel@0 {
        reg = <0>;
        zephyr,gain = "ADC_GAIN_1";
        zephyr,reference = "ADC_REF_INTERNAL";
        zephyr,acquisition-time = <ADC_ACQ_TIME_DEFAULT>;
        zephyr,resolution = <12>;
    };
};
`;

  const lcdHeader = `#ifndef LCD1602_I2C_H
#define LCD1602_I2C_H

#include <zephyr/device.h>
#include <stdbool.h>
#include <stdint.h>

int lcd1602_init(const struct device *i2c_dev);
void lcd1602_clear(void);
void lcd1602_set_cursor(uint8_t row, uint8_t col);
void lcd1602_print(const char *str);
void lcd1602_backlight(bool on);

#endif /* LCD1602_I2C_H */
`;

  const lcdSource = `#include "lcd1602_i2c.h"
#include <zephyr/kernel.h>
#include <zephyr/drivers/i2c.h>

#define LCD_BACKLIGHT 0x08
#define LCD_ENABLE    0x04
#define LCD_RS        0x01

static const struct device *lcd_i2c;
static uint8_t lcd_addr = 0x27;
static uint8_t backlight_mask = LCD_BACKLIGHT;

static int pcf8574_write(uint8_t data)
{
    uint8_t val = data | backlight_mask;
    return i2c_write(lcd_i2c, &val, 1, lcd_addr);
}

static void lcd_pulse_enable(uint8_t data)
{
    pcf8574_write(data | LCD_ENABLE);
    k_busy_wait(5);
    pcf8574_write(data & ~LCD_ENABLE);
    k_busy_wait(50);
}

static void lcd_write4(uint8_t nibble_with_mode)
{
    pcf8574_write(nibble_with_mode);
    lcd_pulse_enable(nibble_with_mode);
}

static void lcd_send(uint8_t val, uint8_t mode)
{
    uint8_t high = (val & 0xF0) | mode;
    uint8_t low  = ((val << 4) & 0xF0) | mode;
    lcd_write4(high);
    lcd_write4(low);
}

static void lcd_cmd(uint8_t cmd)
{
    lcd_send(cmd, 0);
}

static void lcd_data(uint8_t ch)
{
    lcd_send(ch, LCD_RS);
}

int lcd1602_init(const struct device *i2c_dev)
{
    if (!device_is_ready(i2c_dev)) {
        return -ENODEV;
    }
    lcd_i2c = i2c_dev;

    uint8_t probe = LCD_BACKLIGHT;
    if (i2c_write(lcd_i2c, &probe, 1, 0x27) == 0) {
        lcd_addr = 0x27;
    } else if (i2c_write(lcd_i2c, &probe, 1, 0x3F) == 0) {
        lcd_addr = 0x3F;
    } else {
        return -EIO;
    }

    k_msleep(50);
    lcd_write4(0x30);
    k_msleep(5);
    lcd_write4(0x30);
    k_busy_wait(150);
    lcd_write4(0x30);
    k_busy_wait(150);
    lcd_write4(0x20);

    lcd_cmd(0x28);
    lcd_cmd(0x0C);
    lcd1602_clear();
    lcd_cmd(0x06);

    return 0;
}

void lcd1602_clear(void)
{
    lcd_cmd(0x01);
    k_msleep(2);
}

void lcd1602_set_cursor(uint8_t row, uint8_t col)
{
    uint8_t row_offsets[] = { 0x00, 0x40 };
    if (row > 1) {
        row = 1;
    }
    lcd_cmd(0x80 | (col + row_offsets[row]));
}

void lcd1602_print(const char *str)
{
    while (*str) {
        lcd_data((uint8_t)(*str++));
    }
}

void lcd1602_backlight(bool on)
{
    backlight_mask = on ? LCD_BACKLIGHT : 0x00;
    pcf8574_write(0x00);
}
`;

  const wsHeader = `#ifndef WS2812_GPIO_H
#define WS2812_GPIO_H

#include <zephyr/drivers/gpio.h>
#include <stdint.h>

struct rgb_color {
    uint8_t r;
    uint8_t g;
    uint8_t b;
};

int ws2812_init(const struct gpio_dt_spec *spec);
void ws2812_show(const struct rgb_color *pixels, uint32_t count);
void ws2812_fill(uint8_t r, uint8_t g, uint8_t b, uint32_t count);

#endif /* WS2812_GPIO_H */
`;

  const wsSource = `#include "ws2812_gpio.h"
#include <zephyr/kernel.h>
#include <zephyr/sys_clock.h>
#include <zephyr/irq.h>
#include <soc.h>

static GPIO_TypeDef *ws_port = NULL;
static uint32_t ws_pin_mask = 0;

static uint32_t cyc_t0h;
static uint32_t cyc_t1h;
static uint32_t cyc_period;

static GPIO_TypeDef *resolve_stm32_gpio(const struct device *dev)
{
#if DT_NODE_HAS_STATUS(DT_NODELABEL(gpioa), okay)
    if (dev == DEVICE_DT_GET(DT_NODELABEL(gpioa))) return GPIOA;
#endif
#if DT_NODE_HAS_STATUS(DT_NODELABEL(gpiob), okay)
    if (dev == DEVICE_DT_GET(DT_NODELABEL(gpiob))) return GPIOB;
#endif
#if DT_NODE_HAS_STATUS(DT_NODELABEL(gpioc), okay)
    if (dev == DEVICE_DT_GET(DT_NODELABEL(gpioc))) return GPIOC;
#endif
    return NULL;
}

int ws2812_init(const struct gpio_dt_spec *spec)
{
    if (!gpio_is_ready_dt(spec)) {
        return -ENODEV;
    }

    int ret = gpio_pin_configure_dt(spec, GPIO_OUTPUT_INACTIVE);
    if (ret < 0) {
        return ret;
    }

    ws_port = resolve_stm32_gpio(spec->port);
    if (!ws_port) {
        return -ENOTSUP;
    }
    ws_pin_mask = BIT(spec->pin);

    CoreDebug->DEMCR |= CoreDebug_DEMCR_TRCENA_Msk;
    DWT->CYCCNT = 0;
    DWT->CTRL |= DWT_CTRL_CYCCNTENA_Msk;

    uint32_t mhz = sys_clock_hw_cycles_per_sec() / 1000000U;
    cyc_t0h    = (mhz * 35U) / 100U;
    cyc_t1h    = (mhz * 70U) / 100U;
    cyc_period = (mhz * 125U) / 100U;

    return 0;
}

static inline void send_byte(uint8_t byte)
{
    for (int bit = 7; bit >= 0; bit--) {
        uint32_t start = DWT->CYCCNT;
        uint32_t high_cyc = (byte & BIT(bit)) ? cyc_t1h : cyc_t0h;

        ws_port->BSRR = ws_pin_mask;
        while ((DWT->CYCCNT - start) < high_cyc) {
        }
        ws_port->BRR = ws_pin_mask;
        while ((DWT->CYCCNT - start) < cyc_period) {
        }
    }
}

void ws2812_show(const struct rgb_color *pixels, uint32_t count)
{
    if (!ws_port) {
        return;
    }

    unsigned int key = irq_lock();
    for (uint32_t i = 0; i < count; i++) {
        send_byte(pixels[i].g);
        send_byte(pixels[i].r);
        send_byte(pixels[i].b);
    }
    irq_unlock(key);

    k_busy_wait(80);
}

void ws2812_fill(uint8_t r, uint8_t g, uint8_t b, uint32_t count)
{
    struct rgb_color buf[16];
    uint32_t n = (count > 16U) ? 16U : count;

    for (uint32_t i = 0; i < n; i++) {
        buf[i].r = r;
        buf[i].g = g;
        buf[i].b = b;
    }
    ws2812_show(buf, n);
}
`;

  const mainSource = `#include <zephyr/kernel.h>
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

/* Hieu chuan cam bien do am dat (ADC 12-bit: 0..4095) */
#define SOIL_RAW_DRY          ${cfg.soilRawDry}
#define SOIL_RAW_WET          ${cfg.soilRawWet}

/* Nguong dieu khien tu dong */
#define SOIL_PUMP_ON_PCT      ${cfg.soilPumpOnPct}
#define SOIL_PUMP_OFF_PCT     ${cfg.soilPumpOffPct}
#define TEMP_RELAY_ON_C       ${cfg.tempRelayOnC}
#define TEMP_RELAY_OFF_C      ${cfg.tempRelayOffC}

#define RGB_LED_COUNT         ${cfg.rgbLedCount}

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

    printk("\\n=== Smart Garden Zephyr RTOS ===\\n");

    if (!gpio_is_ready_dt(&pump_gpio) || !gpio_is_ready_dt(&relay_gpio)) {
        printk("Loi: GPIO bom/relay chua san sang\\n");
        return 0;
    }
    gpio_pin_configure_dt(&pump_gpio, GPIO_OUTPUT_INACTIVE);
    gpio_pin_configure_dt(&relay_gpio, GPIO_OUTPUT_INACTIVE);

    ret = ws2812_init(&rgb_gpio);
    if (ret < 0) {
        printk("Canh bao: RGB init loi (%d)\\n", ret);
    } else {
        ws2812_fill(0, 20, 0, RGB_LED_COUNT);
    }

    if (!adc_is_ready_dt(&soil_adc)) {
        printk("Loi: ADC chua san sang\\n");
        return 0;
    }
    ret = adc_channel_setup_dt(&soil_adc);
    if (ret < 0) {
        printk("Loi: Cau hinh ADC (%d)\\n", ret);
        return 0;
    }

    if (lcd1602_init(i2c_dev) == 0) {
        lcd_ok = true;
        lcd1602_set_cursor(0, 0);
        lcd1602_print("Smart Garden    ");
        lcd1602_set_cursor(1, 0);
        lcd1602_print("Initializing... ");
    } else {
        printk("Canh bao: Khong tim thay LCD I2C (0x27/0x3F)\\n");
    }

    bool dht_ok = device_is_ready(dht20_dev);
    if (!dht_ok) {
        printk("Canh bao: DHT20 chua san sang\\n");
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
            printk("Loi doc DHT20\\n");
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

        printk("Temp:%d.%dC | Hum:%d.%d%% | Soil:%d%% (raw=%d) | Pump:%s | Relay:%s\\n",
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
`;

  const readme = `# Smart Garden - Zephyr RTOS (STM32F103 + OhStem Shield)

## 1. Giải nén
Giải nén thư mục \`smart_garden\` vào:
\`D:\\zp\\zephyrproject\\applications\\smart_garden\`

## 2. Build và Flash
Mở terminal Zephyr tại \`D:\\zp\\zephyrproject\`:

\`\`\`bash
west build -p always -b ${cfg.boardTarget} applications/smart_garden
west flash
\`\`\`

## 3. Sơ đồ cắm 6 thiết bị trên Shield OhStem
- Công tắc \`3V3_VCC_5V\` trên shield: đặt ở **3V3**
- **DHT20**: Cổng **I2C** (PB8/PB9, địa chỉ 0x38)
- **LCD 16x2 I2C**: Cổng **I2C** (PB8/PB9, tự dò 0x27 hoặc 0x3F)
- **Cảm biến độ ẩm đất**: Cổng **A0** (PA0 / ADC1_IN0)
- **Công tắc USB (Bơm nước)**: Cổng **D3-D4** (PB3 / D3)
- **Công tắc Relay**: Cổng **D5-D6** (PB4 / D5)
- **LED RGB WS2812**: Cổng **D7-D8** (PA8 / D7)
`;

  return [
    { path: 'CMakeLists.txt', language: 'cmake', description: 'Cấu hình build Zephyr CMake', content: cmake },
    { path: 'prj.conf', language: 'ini', description: 'Kconfig bật I2C, ADC, GPIO, Sensor DHT20', content: prjConf },
    { path: 'boards/nucleo_f103rb.overlay', language: 'dts', description: 'Devicetree cho board LOTUS VN (chuẩn Nucleo-F103RB)', content: nucleoOverlay },
    { path: 'boards/stm32_min_dev.overlay', language: 'dts', description: 'Devicetree cho board STM32F103C8T6 (Blue Pill)', content: minDevOverlay },
    { path: 'src/main.c', language: 'c', description: 'Vòng lặp đọc cảm biến, hiển thị LCD và điều khiển tự động', content: mainSource },
    { path: 'src/lcd1602_i2c.h', language: 'c', description: 'Header driver LCD 16x2 PCF8574 I2C', content: lcdHeader },
    { path: 'src/lcd1602_i2c.c', language: 'c', description: 'Driver LCD 16x2 qua I2C tự dò địa chỉ 0x27/0x3F', content: lcdSource },
    { path: 'src/ws2812_gpio.h', language: 'c', description: 'Header driver LED RGB WS2812', content: wsHeader },
    { path: 'src/ws2812_gpio.c', language: 'c', description: 'Driver WS2812 chính xác theo chu kỳ DWT Cortex-M3', content: wsSource },
    { path: 'README.md', language: 'markdown', description: 'Hướng dẫn giải nén, đấu nối và nạp code', content: readme },
  ];
}

export async function buildProjectZip(cfg: ProjectConfig): Promise<Blob> {
  const zip = new JSZip();
  const root = zip.folder('smart_garden');
  if (!root) {
    throw new Error('Cannot create zip folder');
  }

  const files = generateProjectFiles(cfg);
  for (const file of files) {
    root.file(file.path, file.content);
  }

  return zip.generateAsync({
    type: 'blob',
    compression: 'DEFLATE',
    compressionOptions: { level: 9 },
  });
}
