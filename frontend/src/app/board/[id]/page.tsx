import CanvasBoard from "../../../components/CanvasBoard";

export default async function BoardPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <CanvasBoard boardId={id} />;
}
