import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "RoadPace",
    short_name: "RoadPace",
    description: "Paid-by-the-mile trucking scoreboard for mileage, gross pay, and pace.",
    start_url: "/",
    display: "standalone",
    background_color: "#09090b",
    theme_color: "#09090b",
    icons: [
      {
        src: "/icons/roadpace.svg",
        sizes: "any",
        type: "image/svg+xml"
      }
    ]
  };
}
