import TestFlow from "./test-flow";

export const metadata = { title: "5-Second Packaging Test · ShelfNotes" };

export default async function TestPage({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ variant?: string | string[] }>;
}) {
  const { id } = await params;
  const { variant } = await searchParams;
  return <TestFlow id={id} variant={variant === "B" || variant === "C" ? variant : "A"} />;
}
