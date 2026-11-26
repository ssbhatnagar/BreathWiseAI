import { PageContainer } from "@/frontend/components/layout/PageContainer";
import { StatusNotice } from "@/frontend/components/ui/StatusNotice";

export default function Loading() {
  return (
    <PageContainer width="narrow">
      <div style={{ paddingBlock: "3rem" }}>
        <StatusNotice
          description="Preparing application resources..."
          title="Loading BreatheWise AI"
          variant="loading"
        />
      </div>
    </PageContainer>
  );
}
