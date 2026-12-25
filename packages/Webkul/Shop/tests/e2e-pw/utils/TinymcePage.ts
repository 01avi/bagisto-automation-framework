import { expect, type Page } from "@playwright/test";
import { fillTinymce as fill } from "../../../../../../tests/e2e-pw/components/editor.ts";

/** Preserve the original Shop helper signature. */
export function fillTinymce(page: Page, selector: string, content: string) {
    return fill(page, selector, content, expect);
}

export class TinymcePage {
    /** Bind the editor to the current actor. */
    constructor(private readonly page: Page) {}

    /** Write and verify the specified editor. */
    async fillInTinymce(
        iframeSelector: string,
        content: string,
    ): Promise<void> {
        await fillTinymce(this.page, iframeSelector, content);
    }
}
