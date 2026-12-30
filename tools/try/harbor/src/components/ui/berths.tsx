export function Berths({ berths }: { berths: { id: string; name: string; free: boolean }[] }) {
  return (
    <ul className="flex w-72 flex-col gap-2 rounded-lg border bg-card p-4 text-sm">
      {berths.map((berth) => (
        <li key={berth.id} className="flex justify-between">
          <span>{berth.name}</span>
          <span className="text-muted-foreground">{berth.free ? 'Free' : 'Taken'}</span>
        </li>
      ))}
    </ul>
  )
}
