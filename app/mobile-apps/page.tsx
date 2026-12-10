import DealBrowser from "@/components/DealBrowser";

/** Mobile Apps section: lifetime deals on apps already live in the stores. */
export default async function MobileAppsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; category?: string; sort?: string }>;
}) {
  return <DealBrowser title="Mobile Apps" basePath="/mobile-apps" mobile={true} searchParams={await searchParams} />;
}
