// Shrinks a photo or screenshot of a payment receipt in the browser before it is uploaded.
// A 4 MB phone photo usually becomes 80 to 200 KB, which keeps storage small and uploads fast
// even on a weak connection.
const MAX_INPUT = 25 * 1024 * 1024; // refuse anything bigger than 25 MB before even trying
const TARGET = 200 * 1024; // aim for 200 KB or less
const SIDES = [1400, 1100, 900]; // longest side in pixels, tried in this order
const QUALITIES = [0.8, 0.68, 0.55];

const toBlob = (canvas, type, quality) =>
    new Promise((resolve) => canvas.toBlob(resolve, type, quality));

async function decode(file) {
    try {
        return await createImageBitmap(file, {
            imageOrientation: "from-image",
        });
    } catch {
        // older browsers: decode through an <img>
        const src = URL.createObjectURL(file);
        try {
            const img = new Image();
            img.src = src;
            await img.decode();
            return img;
        } finally {
            URL.revokeObjectURL(src);
        }
    }
}

export async function compressImage(file) {
    if (!file || !file.type.startsWith("image/")) {
        throw new Error(
            "Please choose a picture (a screenshot or a photo of your receipt).",
        );
    }
    if (file.size > MAX_INPUT)
        throw new Error("That picture is too large. Choose one under 25 MB.");

    let img;
    try {
        img = await decode(file);
    } catch {
        throw new Error(
            "This picture could not be opened. Try a JPG or PNG screenshot instead.",
        );
    }
    const w0 = img.width || img.naturalWidth;
    const h0 = img.height || img.naturalHeight;

    let best = null;
    for (const side of SIDES) {
        const scale = Math.min(1, side / Math.max(w0, h0));
        const w = Math.max(1, Math.round(w0 * scale));
        const h = Math.max(1, Math.round(h0 * scale));
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "#fff"; // transparent PNGs would turn black as JPEG
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);

        for (const q of QUALITIES) {
            let blob = await toBlob(canvas, "image/webp", q);
            if (!blob || blob.type !== "image/webp")
                blob = await toBlob(canvas, "image/jpeg", q); // Safari
            if (!blob) continue;
            const out = {
                blob,
                ext: blob.type === "image/webp" ? "webp" : "jpg",
                width: w,
                height: h,
            };
            if (!best || blob.size < best.blob.size) best = out;
            if (blob.size <= TARGET) return { ...out, originalSize: file.size };
        }
    }
    if (!best)
        throw new Error(
            "This picture could not be processed. Try another one.",
        );
    return { ...best, originalSize: file.size };
}

export const kb = (bytes) =>
    bytes >= 1024 * 1024
        ? `${(bytes / 1024 / 1024).toFixed(1)} MB`
        : `${Math.max(1, Math.round(bytes / 1024))} KB`;
