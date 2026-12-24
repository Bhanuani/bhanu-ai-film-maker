const ALLOWED_ORIGIN = "https://bhanuani.github.io";
const MAX_REQUEST_ID_LENGTH = 128;
const MAX_PROMPT_LENGTH = 100000;
const MAX_REFERENCES = 20;

function isValidReference(ref) {
  return (
    ref &&
    typeof ref === "object" &&
    typeof ref.name === "string" &&
    ref.name.length > 0 &&
    ref.name.length <= 255 &&
    typeof ref.mimeType === "string" &&
    /^(image|video)\/[a-z0-9.+-]+$/i.test(ref.mimeType) &&
    typeof ref.base64 === "string" &&
    ref.base64.length > 0
  );
}

window.addEventListener("message", (event) => {
  const data = event.data;
  if (
    event.source !== window ||
    event.origin !== ALLOWED_ORIGIN ||
    !data ||
    typeof data !== "object" ||
    data.source !== "cinemotion-studio" ||
    data.type !== "CINEMOTION_SEND_TO_FLOW"
  ) return;
  const { requestId, prompt, references } = data;
  if (
    typeof requestId !== "string" ||
    requestId.trim().length === 0 ||
    requestId.length > MAX_REQUEST_ID_LENGTH ||
    typeof prompt !== "string" ||
    prompt.trim().length === 0 ||
    prompt.length > MAX_PROMPT_LENGTH
  ) return;
  const safeReferences = Array.isArray(references)
    ? references.slice(0, MAX_REFERENCES).filter(isValidReference)
    : [];
  try {
    chrome.runtime.sendMessage({
      type: "CINEMOTION_SEND_TO_FLOW",
      payload: { requestId, prompt, references: safeReferences }
    }, (result) => {
      const runtimeError = chrome.runtime.lastError;
      window.postMessage({
        source: "cinemotion-flow-extension",
        requestId,
        ok: !runtimeError && !!result?.ok,
        message: runtimeError?.message || result?.message || (result?.ok ? "Prompt and references sent to Flow." : "Flow handoff failed.")
      }, ALLOWED_ORIGIN);
    });
  } catch (error) {
    window.postMessage({ source: "cinemotion-flow-extension", requestId, ok: false, message: error?.message || "Extension bridge failed." }, ALLOWED_ORIGIN);
  }
});