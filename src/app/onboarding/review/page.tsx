import { redirect } from "next/navigation";
import { ROUTES } from "@/shared/constants/app";

export default function OnboardingReviewRedirectPage() {
  redirect(ROUTES.RECOMMENDATIONS);
  return null;
}
