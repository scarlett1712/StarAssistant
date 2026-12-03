import { useCallback, useEffect, useRef, useState } from "react";

/** Photos are scaled down so that the longest side is at most this many pixels. */
export const PHOTO_MAX_PX = 960;
export const PHOTO_JPEG_QUALITY = 0.82;

export type FacingMode = "user" | "environment";

interface Options {
  /** The camera runs only while this is true: the dialog is open and no photo has been taken yet. */
  active: boolean;
}

/**
 * The device camera for the capture dialog: starts a stream into a <video> element, switches between the front and back
 * cameras, takes a still picture and always releases the camera when it is no longer needed (a camera left running keeps
 * its light on and drains the battery).
 */
export function useCameraStream({ active }: Options) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [facingMode, setFacingMode] = useState<FacingMode>("user");
  const [cameraError, setCameraError] = useState(false);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
  }, []);

  useEffect(() => {
    if (!active) {
      stopCamera();
      return;
    }
    let cancelled = false;
    async function startCamera() {
      stopCamera();
      if (!navigator.mediaDevices?.getUserMedia) {
        if (!cancelled) setCameraError(true);
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((tr) => tr.stop());
          return;
        }
        streamRef.current = stream;
        setCameraError(false);
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
      } catch {
        if (!cancelled) setCameraError(true);
      }
    }
    void startCamera();
    return () => {
      cancelled = true;
      stopCamera();
    };
  }, [active, facingMode, stopCamera]);

  const switchCamera = () => setFacingMode((m) => (m === "user" ? "environment" : "user"));

  /** The current video frame as a JPEG data URL, mirrored for the front camera so it matches the preview. Null if no frame yet. */
  const takePhoto = (): string | null => {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return null;
    const scale = Math.min(1, PHOTO_MAX_PX / Math.max(video.videoWidth, video.videoHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    if (facingMode === "user") {
      ctx.translate(canvas.width, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", PHOTO_JPEG_QUALITY);
  };

  return { videoRef, facingMode, cameraError, switchCamera, takePhoto, stopCamera };
}
