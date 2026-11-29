import { Auth } from '../../../../components/Auth'
export default function Page({ searchParams }: { searchParams: { as?: string } }) {
  const as = searchParams?.as === 'control-room' ? 'Control room' : undefined
  return <Auth as={as} />
}
