export function compareEvents(a, b) {
  const sourceOrder = Number(b.sourceKind === 'native') - Number(a.sourceKind === 'native');
  return sourceOrder || `${a.date}${a.startTime}`.localeCompare(`${b.date}${b.startTime}`);
}
