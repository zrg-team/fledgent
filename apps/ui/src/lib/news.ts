import type { ListNews } from '@fledgent/contracts'

/**
 * Keeps a list that is asked for again and again. Only what is new comes over, and everything
 * else stays the same object, so that only the rows that changed are drawn again.
 */
export class Latest<T, News extends ListNews<T> = ListNews<T>> {
  private at = 0
  private list: T[] = []
  private turn: Promise<unknown> = Promise.resolve()
  constructor(
    private readonly ask: (since: number) => Promise<News>,
    private readonly name: (x: T) => string,
  ) {}
  /** One question after the other, because each is about what is new since the last answer. */
  next(receive?: (news: News) => void): Promise<T[]> {
    const turn = this.turn.then(() => this.take(receive))
    this.turn = turn.catch(() => {})
    return turn
  }
  private async take(receive?: (news: News) => void) {
    const news = await this.ask(this.at)
    const { at, ids, list } = news
    const known = new Map([...this.list, ...list].map((x) => [this.name(x), x]))
    const next = ids.flatMap((id) => known.get(id) ?? [])
    // One that nobody has told about would be missing for good.
    this.at = next.length === ids.length ? at : 0
    if (next.length !== this.list.length || next.some((x, i) => x !== this.list[i])) this.list = next
    receive?.(news)
    return this.list
  }
}
