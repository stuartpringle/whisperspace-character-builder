// Random sci-fi character names for the Random button and the Origin step.


export const SCI_FI_NAME_PARTS_A = [
  "al", "ar", "ax", "ca", "cor", "cy", "da", "el", "ex", "fi", "ka", "kel", "ly", "my", "ny",
  "or", "ra", "ry", "sa", "sy", "ta", "va", "xe", "za",
];

export const SCI_FI_NAME_PARTS_B = [
  "dara", "en", "eris", "ion", "ira", "is", "ix", "oran", "or", "os", "ra", "rin", "rys", "tar",
  "ther", "thia", "tor", "vek", "vyn", "xis", "yon",
];

export const SCI_FI_SURNAME_A = [
  "ash", "black", "chrome", "dusk", "ember", "frost", "grim", "halo", "iron", "nova", "onyx",
  "quill", "rime", "shadow", "silk", "star", "stone", "storm", "void", "wraith",
];

export const SCI_FI_SURNAME_B = [
  "bane", "crest", "drift", "fall", "field", "flare", "forge", "line", "mark", "mesh", "node",
  "pulse", "ray", "reach", "runner", "shift", "spark", "stride", "veil", "ward",
];

export const SCI_FI_CALLSIGNS = [
  "Ghost", "Vector", "Echo", "Patch", "Nova", "Flux", "Cipher", "Static", "Zero", "Shift",
];

export const capitalize = (value: string) =>
  value ? `${value.charAt(0).toUpperCase()}${value.slice(1).toLowerCase()}` : "";

export const pick = <T,>(items: T[]): T => items[Math.floor(Math.random() * items.length)];

export const generateSciFiName = () => {
  const given = capitalize(`${pick(SCI_FI_NAME_PARTS_A)}${pick(SCI_FI_NAME_PARTS_B)}`);
  const surname = capitalize(`${pick(SCI_FI_SURNAME_A)}${pick(SCI_FI_SURNAME_B)}`);
  if (Math.random() < 0.25) {
    return `${given} ${surname} "${pick(SCI_FI_CALLSIGNS)}"`;
  }
  return `${given} ${surname}`;
};
