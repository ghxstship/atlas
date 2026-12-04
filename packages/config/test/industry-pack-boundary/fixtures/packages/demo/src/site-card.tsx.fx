// A venue in a comment is not read.
import { useState } from "react";

export function SiteCard({ venueName, venue_id }: { venueName: string; venue_id: string }) {
  const [eventScale] = useState("large");
  const href = `/api/v1/venues/${venue_id}`;
  const label = "Load-in starts at noon";
  return (
    <a href={href} title={label}>
      Crew call for {venueName} at {eventScale}
    </a>
  );
}

export const technical = { domain_event_types: "webhook", trigger_event_type: "x" };
export const packed = { stakeholder_pack: 1, packs: 2 };
