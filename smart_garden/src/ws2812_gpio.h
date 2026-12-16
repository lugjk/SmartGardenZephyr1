#ifndef WS2812_GPIO_H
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

#endif
