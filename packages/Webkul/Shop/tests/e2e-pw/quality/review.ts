export const reviewExpiry = "2027-01-19";

/** Remain strict unless a time-limited comparison was explicitly requested. */
export function compareKnown(
    flag = process.env.QUALITY_COMPARE_KNOWN,
    now = Date.now(),
) {
    return flag === "1" && now < Date.parse(reviewExpiry);
}
