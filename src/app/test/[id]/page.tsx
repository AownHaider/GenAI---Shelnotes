import TestFlow from "./test-flow";

export const metadata = { title: "5-Second Packaging Test · ShelfNotes" };

export default async function TestPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <TestFlow id={id} />;
}
