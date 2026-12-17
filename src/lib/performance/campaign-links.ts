// Fixed public marketing destinations. Never accept arbitrary URLs or personal identifiers.
export const destinations = {
  clinic: [{ label: "Clinic homepage", url: "https://holisticdrbright.com/" }],
  corporate: [{ label: "Corporate wellness", url: "https://holisticdrbright.com/corporate/" }],
  digital: [{ label: "Bright Digital Solutions", url: "https://brightdigitalsolutions.ai/" }],
  dspiked: [{ label: "D-Spiked homepage", url: "https://dspiked.com/" }],
  longevity: [
    { label: "AI Longevity Pro", url: "https://ailongevitypro.app/" },
    { label: "Desktop Pro", url: "https://ailongevitypro.app/desktop" },
  ],
} as const;
export const campaignChannels = {
  instagram: "social",
  facebook: "social",
  youtube: "social",
  tiktok: "social",
  linkedin: "social",
  "google-business": "organic",
  email: "email",
  outreach: "email",
} as const;
export const formats = ["reel", "carousel", "story", "video", "email", "post", "profile"] as const;

export function campaignLink(unit: string, destination: number, channel: string, format: string, day: string, serial: number): string | null {
  if (!Object.hasOwn(destinations, unit) || !Object.hasOwn(campaignChannels, channel) ||
      !(formats as readonly string[]).includes(format) ||
      !Number.isInteger(destination) || !Number.isInteger(serial) || serial < 1 || serial > 999 ||
      !/^20\d{2}-\d{2}-\d{2}$/.test(day)) return null;
  const date = new Date(day + "T00:00:00Z");
  if (!Number.isFinite(date.valueOf()) || date.toISOString().slice(0, 10) !== day) return null;
  const target = destinations[unit as keyof typeof destinations][destination];
  if (!target) return null;
  const id = "bo-" + unit + "-" + day.replaceAll("-", "") + "-" + String(serial).padStart(3, "0");
  const url = new URL(target.url);
  url.searchParams.set("utm_source", channel);
  url.searchParams.set("utm_medium", campaignChannels[channel as keyof typeof campaignChannels]);
  url.searchParams.set("utm_campaign", id);
  url.searchParams.set("utm_id", id);
  url.searchParams.set("utm_content", format);
  return url.toString();
}
