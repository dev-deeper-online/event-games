/**
 * Whether guests can still join and start games. Defaults to closed so the display shows the closing thanks
 * instead of the join QR code; set NEXT_PUBLIC_JOINING_OPEN=1 to bring the QR code and Start button back.
 */
export const joiningOpen = process.env.NEXT_PUBLIC_JOINING_OPEN === "1";
