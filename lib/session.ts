import { cookies } from 'next/headers'
import { staff } from './policy-system'
/** Demo sign-in: anyone can act as any of these people. The real product would use Tarnfield's single sign-on. */
export async function me() {
  const id = (await cookies()).get('acting_as')?.value
  return staff.find((s) => s.id === id) ?? staff[0]
}
