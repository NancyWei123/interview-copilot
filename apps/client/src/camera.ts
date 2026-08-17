import { Camera, CameraResultType, CameraSource } from "@capacitor/camera";

export async function takePhonePhoto(): Promise<string> {
  const photo = await Camera.getPhoto({
    quality: 88,
    allowEditing: false,
    correctOrientation: true,
    resultType: CameraResultType.DataUrl,
    source: CameraSource.Camera,
    saveToGallery: false,
    width: 2000,
    webUseInput: true,
  });
  if (!photo.dataUrl) throw new Error("Camera did not return an image.");
  return photo.dataUrl;
}

export async function captureWebcamDataUrl(): Promise<string> {
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { width: { ideal: 1920 }, height: { ideal: 1080 } },
    audio: false,
  });
  try {
    const video = document.createElement("video");
    video.srcObject = stream;
    video.muted = true;
    video.playsInline = true;
    await video.play();
    await new Promise<void>((resolve) => {
      if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) resolve();
      else
        video.addEventListener("loadeddata", () => resolve(), { once: true });
    });
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth || 1280;
    canvas.height = video.videoHeight || 720;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Could not initialize camera canvas.");
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.88);
  } finally {
    stream.getTracks().forEach((track) => track.stop());
  }
}
