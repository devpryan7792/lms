import { CheckoutSuccessClient } from './CheckoutSuccessClient';

export default async function CheckoutSuccessPage({
  params,
}: {
  params: Promise<{ courseSlug: string }>;
}) {
  const { courseSlug } = await params;
  return <CheckoutSuccessClient courseSlug={courseSlug} />;
}
