interface BrandLogoProps {
  theme?: "dark" | "light";
  size?: "sm" | "md" | "lg";
  iconOnly?: boolean;
}

const BRAND_BLUE = "#1D92FC";

export function BrandLogo({
  theme = "dark",
  size = "md",
  iconOnly = false,
}: BrandLogoProps) {
  const foreground = theme === "dark" ? "#F5F7FB" : "#111D31";

  return (
    <span className={`brand-logo brand-${size} brand-${theme}`} aria-label="HTM">
      <svg
        className="brand-mark"
        viewBox="0 0 58 54"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        {/* Left figure (HTM blue) */}
        <circle cx="19" cy="10.5" r="4.4" fill={BRAND_BLUE} />
        <path
          d="M15.2 17.5C15.2 16.4 16.1 15.6 17.2 15.6H19.4C20.5 15.6 21.4 16.4 21.5 17.5L22.2 22.8L29 24.1C29.7 24.2 30.1 24.9 30 25.6C29.8 26.3 29.2 26.7 28.5 26.6L20.8 25.4L20.3 37.8L16.3 36.7L15.2 17.5Z"
          fill={BRAND_BLUE}
        />

        {/* Right figure (white on dark / navy on light) */}
        <circle cx="32.5" cy="10.5" r="4.4" fill={foreground} />
        <path
          d="M36.3 17.5C36.3 16.4 35.4 15.6 34.3 15.6H32.1C31 15.6 30.1 16.4 30 17.5L29.3 22.8L22.8 24.3C22.1 24.5 21.7 25.2 21.9 25.9C22.1 26.6 22.8 26.9 23.5 26.8L30.8 25.4L31.4 34.6L35.4 31.1L36.3 17.5Z"
          fill={foreground}
        />

        {/* Dynamic checkmark / growth arrow */}
        <path
          d="M3.5 38.6C8.5 36.2 14.3 35.2 19.6 35.4L22.4 42.1L40.4 25.6L36.7 22.4L53.2 19.6L49.5 36.2L45.9 32.8L21.5 51.6L16.8 39.2L3.5 38.6Z"
          fill={BRAND_BLUE}
        />
      </svg>

      {!iconOnly && (
        <span className="brand-wordmark" style={{ color: foreground }}>
          Htm<span className="brand-dot" style={{ color: BRAND_BLUE }}>.</span>
        </span>
      )}
    </span>
  );
}
