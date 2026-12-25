/** Cover all two-factor combinations using three independent binary choices. */
export const matrix = Array.from({ length: 8 }, (_, index) => {
    const outlet = Boolean(index & 1);
    const arabic = Boolean(index & 2);
    const euro = Boolean(index & 4);
    return {
        channel: outlet ? "outlet" : "default",
        origin: outlet ? "http://127.0.0.1:8010" : "http://127.0.0.1:8011",
        locale: arabic ? "ar" : "en",
        currency: euro ? "EUR" : "USD",
        browser: outlet !== arabic ? "firefox" : "chromium",
        viewport: arabic !== euro ? "mobile" : "desktop",
    } as const;
});

export type Sample = (typeof matrix)[number];
