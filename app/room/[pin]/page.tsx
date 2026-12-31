
export const instant = false;

import QuizApp from "@/components/QuizApp";

export default async function RoomPage({
  params,
}: {
  params: Promise<{ pin: string }>;
}) {
  const { pin } = await params;

  return <QuizApp screen="room" roomPinParam={pin} />;
}
