#include "lcd1602_i2c.h"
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
