import DealBrowser from "@/components/DealBrowser";

/** Browse all software deals (category filter, search, sort). */
export default async function BrowsePage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; category?: string; sort?: string }>;
}) {
  return <DealBrowser title="Browse deals" basePath="/browse" mobile={false} searchParams={await searchParams} />;
}
