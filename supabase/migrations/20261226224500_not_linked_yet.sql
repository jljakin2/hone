-- The order of the page of primitives with no links (decision 0057): the ones
-- Hone has the strongest candidates for first.

-- `suggest_links` for every such note at once, by the same weights
-- and the same bar (20261226224426_model_link_picks.sql): shared tags,
-- uncommon words shared, and what is two links away, which for these notes is
-- only what else is linked to their own source. One pass over the workspace
-- rather than a call for each note. A change to the weights there is made here
-- too. It hands back ids alone, and only of notes with something to suggest.
create function public.order_unlinked_notes(p_workspace_id uuid)
returns uuid[]
language sql
stable
security invoker
set search_path = ''
set jit = off
set work_mem = '32MB'
as $$
  with every_note as materialized (
    select row_number() over ()::integer as at, n.id, n.source_id, n.source, n.search, n.kind, n.in_inbox,
      length(n.search) as words, n.updated_at
    from public.notes n
    where n.workspace_id = p_workspace_id
  ),
  size as materialized (
    select count(*)::float8 + 1 as notes, greatest(3, (count(*) + 1) / 12.0) as uncommon
    from every_note
  ),
  -- A primitive with no link but the one to its own source, which its page does not count either.
  linked as materialized (
    select l.note_a as id, l.note_b as other from public.note_links l where l.workspace_id = p_workspace_id
    union all
    select l.note_b, l.note_a from public.note_links l where l.workspace_id = p_workspace_id
  ),
  unlinked as materialized (
    select n.at, n.id, n.source_id, n.source, n.updated_at
    from every_note n
    where not n.in_inbox
      and n.kind in ('idea', 'question', 'quote', 'story', 'experiment')
      and not exists (select 1 from linked where linked.id = n.id and linked.other is distinct from n.source_id)
  ),
  tagged as materialized (
    select n.at, t.tag_id
    from public.note_tags t
    join every_note n on n.id = t.note_id
  ),
  -- A tag on more than half the notes weighs next to nothing, and is on too many pairs to look at.
  -- A rare one is enough by itself. A common one only counts beside something else, and one on over a fifth not at all.
  tag_uses as materialized (
    select tagged.tag_id, 2 * power(ln(size.notes / count(*)) / ln(size.notes), 2) as weight,
      count(*) <= greatest(3, size.notes / 50) as enough, count(*) <= greatest(5, size.notes / 5) as counts
    from tagged
    cross join size
    group by tagged.tag_id, size.notes
    having count(*) between 2 and greatest(5, size.notes / 2)
  ),
  by_tag as (
    select mine.at, other.at as found, sum(tag_uses.weight) as score, bool_or(tag_uses.enough) as enough,
      bool_or(tag_uses.counts) as counts
    from tagged mine
    join unlinked on unlinked.at = mine.at
    join tag_uses on tag_uses.tag_id = mine.tag_id
    join tagged other on other.tag_id = mine.tag_id and other.at <> mine.at
    group by mine.at, other.at
  ),
  by_link as (
    select unlinked.at, other.at as found, 1 / ln(1 + greatest(beside.links, 2)) as score
    from unlinked
    join linked mine on mine.id = unlinked.id
    join (
      select linked.id, linked.other, count(*) over (partition by linked.id)::float8 as links from linked
    ) beside on beside.id = mine.other
    join every_note other on other.id = beside.other and other.at <> unlinked.at
  ),
  uncommon as materialized (
    select word.lexeme, power(ln(size.notes / count(*)) / ln(size.notes), 2) as weight, array_agg(n.at) as used_in
    from every_note n
    cross join lateral unnest(n.search) as word
    cross join size
    where word.lexeme ~ '^[[:alpha:]]{3,}$'
    group by word.lexeme, size.notes, size.uncommon
    having count(*) between 2 and size.uncommon
  ),
  -- A note's tags and its source are written out in a vault file's text too, and those have counted already.
  tag_names as (
    select tagged.at, string_agg(tags.name, ' ') as names
    from tagged
    join public.tags on tags.id = tagged.tag_id
    group by tagged.at
  ),
  said as materialized (
    select unlinked.at, word.lexeme
    from unlinked
    left join tag_names on tag_names.at = unlinked.at
    cross join lateral unnest(
      to_tsvector('english'::regconfig, coalesce(unlinked.source, '') || ' ' || coalesce(tag_names.names, ''))
    ) as word
  ),
  by_word as (
    select mine.at, other.at as found, sum(uncommon.weight) as score, count(*) >= 2 as counts
    from uncommon
    cross join lateral unnest(uncommon.used_in) as mine (at)
    cross join lateral unnest(uncommon.used_in) as other (at)
    where mine.at = any ((select array_agg(unlinked.at) from unlinked)::integer[])
      and other.at <> mine.at
      and (mine.at, uncommon.lexeme) not in (select said.at, said.lexeme from said)
    group by mine.at, other.at
  ),
  pairs as (
    select found.at, found.found, sum(found.score) as score, sum(found.word_score) as word_score
    from (
      select by_tag.at, by_tag.found, by_tag.score, 0 as word_score, by_tag.enough, by_tag.counts from by_tag
      union all select by_link.at, by_link.found, by_link.score, 0, true, true from by_link
      union all select by_word.at, by_word.found, 0, by_word.score, false, by_word.counts from by_word
    ) as found
    group by found.at, found.found
    having bool_or(found.enough) or count(*) filter (where found.counts) >= 2
  ),
  best as (
    select unlinked.id, unlinked.updated_at,
      max(pairs.score + least(2, 3 * pairs.word_score / ln(20 + other.words))) as score
    from pairs
    join unlinked on unlinked.at = pairs.at
    join every_note other on other.at = pairs.found
    where other.id is distinct from unlinked.source_id
      and (unlinked.id, other.id) not in (
        select d.note_id, d.dismissed_id from public.link_dismissals d where d.workspace_id = p_workspace_id
      )
    group by unlinked.id, unlinked.updated_at
  )
  select coalesce(array_agg(best.id order by best.score desc, best.updated_at desc, best.id), '{}')
  from best;
$$;

revoke execute on function public.order_unlinked_notes(uuid) from public, anon;
grant execute on function public.order_unlinked_notes(uuid) to authenticated;
