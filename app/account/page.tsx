import { Account } from "./account";

export default async function AccountPage({ searchParams }: {
  searchParams: Promise<{ invitation?: string }>;
}) {
  const { invitation } = await searchParams;
  return <Account invitation={typeof invitation === "string" ? invitation : undefined} />;
}
