"use client";

import { useEffect, useRef, useState } from "react";
import Icon from "@/components/ra/Icon";
import { Button, inputClass } from "@/components/ra/ui";

export interface ScanFeedback {
  message: string;
  type?: "success" | "error" | "info";
}

type Detector = { detect: (source: CanvasImageSource) => Promise<{ rawValue: string }[]> };
type DetectorCtor = new (opts?: { formats?: string[] }) => Detector;

const FORMATS = ["ean_13", "ean_8", "upc_a", "upc_e", "code_128", "code_39", "code_93", "itf", "codabar", "qr_code", "data_matrix"];

/**
 * The phone's barcode scanner (components/scanner/BarcodeScannerModal): the
 * camera finds a barcode or QR code where the browser can read them, and a
 * code can always be typed instead (a USB scanner types it too).
 */
export default function BarcodeScanner({
  onClose,
  onScan,
  title = "Scan Barcode or QR Code",
  subtitle = "Position the code within the frame to scan",
  keepOpenOnScan = false,
  doneButtonLabel,
  scanFeedback,
}: {
  onClose: () => void;
  onScan: (code: string) => void;
  title?: string;
  subtitle?: string;
  keepOpenOnScan?: boolean;
  doneButtonLabel?: string;
  scanFeedback?: ScanFeedback | null;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const [camera, setCamera] = useState<"starting" | "on" | "unsupported" | "denied">("starting");
  const [manual, setManual] = useState("");
  const [torch, setTorch] = useState(false);
  const trackRef = useRef<MediaStreamTrack | null>(null);
  const onScanRef = useRef(onScan);
  const lockRef = useRef(false);
  useEffect(() => {
    onScanRef.current = onScan;
  });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  useEffect(() => {
    let stream: MediaStream | null = null;
    let raf = 0;
    let stopped = false;
    const Ctor = (window as unknown as { BarcodeDetector?: DetectorCtor }).BarcodeDetector;
    if (!Ctor || !navigator.mediaDevices?.getUserMedia) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setCamera("unsupported");
      return;
    }
    const detector = new Ctor({ formats: FORMATS });
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
        if (stopped) return stream.getTracks().forEach((t) => t.stop());
        trackRef.current = stream.getVideoTracks()[0] ?? null;
        if (video.current) {
          video.current.srcObject = stream;
          await video.current.play().catch(() => undefined);
        }
        setCamera("on");
        const tick = async () => {
          if (stopped || !video.current) return;
          if (!lockRef.current && video.current.readyState >= 2) {
            try {
              const found = await detector.detect(video.current);
              const code = found[0]?.rawValue?.trim();
              if (code) {
                lockRef.current = true;
                navigator.vibrate?.(80);
                onScanRef.current(code);
                if (!keepOpenOnScan) return onClose();
                // Don't read the same code again straight away.
                setTimeout(() => (lockRef.current = false), 1200);
              }
            } catch {
              /* a frame it couldn't read */
            }
          }
          raf = requestAnimationFrame(() => void tick());
        };
        void tick();
      } catch {
        setCamera("denied");
      }
    })();
    return () => {
      stopped = true;
      cancelAnimationFrame(raf);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [keepOpenOnScan, onClose]);

  const toggleTorch = async () => {
    const track = trackRef.current as (MediaStreamTrack & { applyConstraints: (c: unknown) => Promise<void> }) | null;
    if (!track) return;
    try {
      await track.applyConstraints({ advanced: [{ torch: !torch }] });
      setTorch(!torch);
    } catch {
      /* this camera has no light */
    }
  };

  const submitManual = (e: React.FormEvent) => {
    e.preventDefault();
    const code = manual.trim();
    if (!code) return;
    onScan(code);
    setManual("");
    if (!keepOpenOnScan) onClose();
  };

  return (
    <div className="fixed inset-0 z-[70] bg-black text-white flex flex-col" role="dialog" aria-modal="true" aria-label={title}>
      <div className="flex items-start gap-3 p-4 pt-[max(16px,env(safe-area-inset-top))]">
        <div className="flex-1">
          <p className="text-[18px] font-semibold">{title}</p>
          <p className="text-[13.5px] text-white/70">{subtitle}</p>
        </div>
        {camera === "on" && (
          <button type="button" onClick={toggleTorch} aria-label={torch ? "Turn off light" : "Turn on light"} className="w-10 h-10 rounded-full bg-white/15 inline-flex items-center justify-center">
            <Icon name="zap" size={18} />
          </button>
        )}
        <button type="button" onClick={onClose} aria-label="Close" className="w-10 h-10 rounded-full bg-white/15 inline-flex items-center justify-center">
          <Icon name="x" size={20} />
        </button>
      </div>

      <div className="flex-1 relative flex items-center justify-center overflow-hidden">
        <video ref={video} playsInline muted className={`absolute inset-0 w-full h-full object-cover ${camera === "on" ? "" : "hidden"}`} />
        {camera === "on" ? (
          <div className="relative w-[min(75vw,280px)] aspect-square rounded-[24px] border-[3px] border-white/90 shadow-[0_0_0_9999px_rgba(0,0,0,0.45)]" />
        ) : camera === "starting" ? (
          <p className="text-white/70 text-[14px]">Starting the camera…</p>
        ) : (
          <div className="max-w-[340px] text-center px-6">
            <span className="w-16 h-16 rounded-full bg-white/10 inline-flex items-center justify-center mb-4">
              <Icon name="camera" size={30} />
            </span>
            <p className="text-[17px] font-semibold">{camera === "denied" ? "Camera Access Required" : "Type the code instead"}</p>
            <p className="text-[13.5px] text-white/70 mt-1.5">
              {camera === "denied"
                ? "Allow camera access for this site in your browser to scan barcodes and QR codes, or type the code below."
                : "This browser can't read barcodes from the camera. Type the code below, or use a USB barcode scanner."}
            </p>
          </div>
        )}
        {scanFeedback && (
          <div
            className={`absolute bottom-6 left-1/2 -translate-x-1/2 w-[calc(100%-32px)] max-w-[420px] rounded-[14px] px-4 py-3 text-[14px] font-medium ${
              scanFeedback.type === "error" ? "bg-ra-red text-white" : scanFeedback.type === "info" ? "bg-white text-black" : "bg-ra-green text-white"
            }`}
          >
            {scanFeedback.message}
          </div>
        )}
      </div>

      <form onSubmit={submitManual} className="p-4 pb-[max(16px,env(safe-area-inset-bottom))] flex flex-col gap-2.5 bg-black">
        <div className="flex gap-2">
          <input value={manual} onChange={(e) => setManual(e.target.value)} placeholder="Enter barcode manually" aria-label="Barcode" autoFocus={camera !== "on"} className={`${inputClass} !bg-white/10 !border-white/20 !text-white placeholder:!text-white/50`} />
          <Button type="submit" variant="accent" disabled={!manual.trim()}>
            Use
          </Button>
        </div>
        {keepOpenOnScan && (
          <Button variant="secondary" full onClick={onClose}>
            {doneButtonLabel ?? "Done"}
          </Button>
        )}
      </form>
    </div>
  );
}
