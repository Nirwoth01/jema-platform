import { MessagingExperience } from '@/components/MessagingExperience';

export default async function ConversationPage({ params }: { params: Promise<{ conversationId: string }> }) {
  const { conversationId } = await params;
  return <MessagingExperience conversationId={conversationId} />;
}
