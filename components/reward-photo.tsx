"use client";

import { useState } from "react";
import type { RewardIcon as Icon } from "@/lib/rewards";
import { rewardPhoto } from "@/lib/reward-photos";
import { RewardIcon } from "./ui";

/*
  A prize photo in a fixed frame: set aspect ratio, cropped to fill, hairline border, flat placeholder behind.
  Locked prizes are shown desaturated and dimmed. When there is no photo for the fan's club, or the photo
  fails to load, the small drawn icon in the club's colours sits on the same placeholder instead.
*/

export function RewardPhoto({
  icon,
  teamId,
  locked,
  className = "",
  iconSize = 72,
}: {
  icon: Icon;
  teamId: string;
  locked: boolean;
  /** Sizing for the frame, including its aspect ratio, e.g. "aspect-[3/2] w-full". */
  className?: string;
  iconSize?: number;
}) {
  const photo = rewardPhoto(icon, teamId);
  return (
    <div className={`relative overflow-hidden rounded-inset border border-line bg-turf ${className}`}>
      {photo ? (
        // Keyed by src so a different photo starts with a clean load state.
        <Img key={photo.src} src={photo.src} width={photo.width} height={photo.height} alt={photo.alt} locked={locked} icon={icon} teamId={teamId} iconSize={iconSize} />
      ) : (
        <Fallback icon={icon} teamId={teamId} locked={locked} size={iconSize} />
      )}
    </div>
  );
}

function Img({
  src,
  width,
  height,
  alt,
  locked,
  icon,
  teamId,
  iconSize,
}: {
  src: string;
  width: number;
  height: number;
  alt: string;
  locked: boolean;
  icon: Icon;
  teamId: string;
  iconSize: number;
}) {
  const [failed, setFailed] = useState(false);
  if (failed) return <Fallback icon={icon} teamId={teamId} locked={locked} size={iconSize} />;
  return (
    // A plain <img>: the photos are hotlinked from Wikimedia Commons, which serves sized thumbnails itself.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      width={width}
      height={height}
      alt={alt}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-300 ease-snap ${locked ? "opacity-45 grayscale" : "opacity-100"}`}
    />
  );
}

function Fallback({ icon, teamId, locked, size }: { icon: Icon; teamId: string; locked: boolean; size: number }) {
  return (
    <div className={`absolute inset-0 grid place-items-center ${locked ? "opacity-45 grayscale" : ""}`}>
      <RewardIcon icon={icon} teamId={teamId} size={size} />
    </div>
  );
}
