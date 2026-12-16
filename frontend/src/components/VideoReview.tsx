/**
 * Where a video's publication stands (specs/access-policy.md): the game's owner asks, an
 * admin accepts or rejects with a reason. Shared by the video list, the video page and the
 * publish dialog.
 */
import { Clock, XCircle } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Badge } from "@/components/base/badges/badges";
import { api } from "../api/client";
import type { Video } from "../api/types";

/** Public, or on its way to it: what a "published" tick means for the owner. */
export const wantsPublic = (v: Video) => v.audience === "public" || v.review === "pending";

/** Ask for publication, or take it back: unpublish a public video, withdraw a request. */
export function setPublication(v: Video, on: boolean): Promise<Video> {
  if (on) return api.videos.requestPublication(v.id);
  return v.audience === "public"
    ? api.videos.unpublish(v.id)
    : api.videos.withdrawPublication(v.id);
}

/** "Awaiting review" or "Not accepted" (with the reason as its tooltip); nothing otherwise. */
export function ReviewBadge({ video, size = "sm" }: { video: Video; size?: "sm" | "md" }) {
  const { t } = useTranslation();
  if (video.review === "pending")
    return (
      <Badge type="pill-color" color="warning" size={size}>
        <Clock className="mr-1 size-3" aria-hidden />
        {t("review.pending")}
      </Badge>
    );
  if (video.review === "rejected")
    return (
      <span title={video.review_reason ?? undefined}>
        <Badge type="pill-color" color="error" size={size}>
          <XCircle className="mr-1 size-3" aria-hidden />
          {t("review.rejected")}
        </Badge>
      </span>
    );
  return null;
}
