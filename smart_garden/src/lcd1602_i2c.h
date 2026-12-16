#ifndef LCD1602_I2C_H
#define LCD1602_I2C_H

#include <zephyr/device.h>
#include <stdbool.h>
#include <stdint.h>

int lcd1602_init(const struct device *i2c_dev);
void lcd1602_clear(void);
void lcd1602_set_cursor(uint8_t row, uint8_t col);
void lcd1602_print(const char *str);
void lcd1602_backlight(bool on);

#endif
