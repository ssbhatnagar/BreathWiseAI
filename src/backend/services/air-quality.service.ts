import {
  NotImplementedError,
  type AirQualityContextInput,
  type AirQualityResponse,
} from "@/backend/types/air-quality";

export async function getAirQualityContext(
  input: AirQualityContextInput
): Promise<AirQualityResponse> {
  void input;
  throw new NotImplementedError("getAirQualityContext");
}
