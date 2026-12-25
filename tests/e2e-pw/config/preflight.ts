import { assertLaunch, type Suite } from "./profiles.ts";
import { logPreflight } from "../core/logger.ts";

/** Check execution capabilities before Playwright creates workers. */
export default function preflight(config: {
    metadata: { suite: Suite; run: string };
}) {
    const { suite, run } = config.metadata;

    try {
        assertLaunch(suite, process.env);
    } catch (error) {
        logPreflight(suite, error);
        throw error;
    }

    process.env.BAGISTO_E2E_RUN_ID = run;
    logPreflight(suite);
}
