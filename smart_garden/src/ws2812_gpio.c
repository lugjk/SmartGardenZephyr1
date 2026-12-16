#include "ws2812_gpio.h"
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
