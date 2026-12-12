/** The Capicúa logo (src/brand): the word spelled in tiles. */
import { BRAND, logoMarkup, svgUrl } from "../brand/brand";

const LOGO_URL = svgUrl(logoMarkup());

export function Logo({ size = "md" }: { size?: "md" | "lg" }) {
  return (
    <img
      src={LOGO_URL}
      alt={BRAND.name}
      className={size === "lg" ? "h-20 w-auto" : "h-11 w-auto"}
      draggable={false}
    />
  );
}
