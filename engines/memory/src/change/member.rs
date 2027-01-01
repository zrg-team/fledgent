//! The same undo log as project memory records the two sides of a Share.
//! A member has a list of its notes like a client, because one of them may keep these notes itself.
use super::*;

impl Index {
    pub fn save_member(&mut self, member: &str, q: &Save) -> Result<Done, String> {
        let dir = self.member_dir(&q.place, member)?;
        let old =
            q.id.as_ref()
                .map(|id| self.owned_card(&q.place, member, id, q.seen.as_deref()))
                .transpose()?;
        // In its own folder a note has only the name of its file.
        let text = q.text.replace("\r\n", "\n").replace("[[own/", "[[");
        let text = text.trim();
        let title = q
            .title
            .as_ref()
            .map(|s| s.split_whitespace().collect::<Vec<_>>().join(" "))
            .filter(|s| !s.is_empty());
        if text.is_empty() {
            return Err(EMPTY.into());
        }
        if text.chars().count() > MOST || title.as_ref().is_some_and(|t| t.chars().count() > 240) {
            return Err(LONG.into());
        }
        let search = q.search.as_deref().map(notes::searched);
        let said = [Some(text), title.as_deref(), search.as_deref()];
        if q.by.is_some() && said.into_iter().flatten().any(has) {
            return Err(SECRET.into());
        }
        let want = Want { kind: q.kind, title: title.as_deref(), text, search: search.as_deref() };
        let mut work = self.work();
        work.by = Writer { client: q.by, session: q.session.clone() };
        let title = want.head();
        let kept = Kept {
            token: String::new(),
            at: now(),
            removed: false,
            place: q.place.clone(),
            kind: q.kind,
            title,
            text: old.map_or_else(|| text.to_owned(), |c| self.text(c).into_owned()),
            clients: Client::ALL.to_vec(),
            back: vec![],
        };
        let changed = if let Some(c) = old {
            c.items.iter().try_for_each(|i| {
                let item = &self.items[*i];
                let lost = item.gist.listed == Listed::No;
                work.change(item, &want, c.title != want.head(), lost)
            })
        } else {
            work.add_note(&dir, &want)
        };
        let back = work.back.clone();
        let token = work.finish(kept, changed)?;
        self.moved(&back);
        self.again();
        let id = self
            .within(&q.place)
            .find(|c| {
                c.member.as_deref() == Some(member) && self.first(c).gist.same == same_sum(text)
            })
            .map(|c| c.id.clone());
        Ok(Done { id, token, ..Default::default() })
    }
    pub fn share_member(
        &mut self,
        place: &str,
        member: &str,
        id: &str,
        seen: Option<&str>,
    ) -> Result<Done, String> {
        let card = self.owned_card(place, member, id, seen)?;
        let dir = self.place(place).and_then(|p| self.base(p)).ok_or(NO_WAY)?;
        let item = self.first(card);
        let body = self.text(card).into_owned();
        let (title, search) = (Some(&*card.title), item.search.as_deref());
        let want = Want { kind: card.kind, title, text: &body, search };
        let mut work = self.work();
        work.by = Writer { client: item.writer(), session: item.session.clone() };
        let kept = Kept {
            token: String::new(),
            at: now(),
            removed: false,
            place: place.into(),
            kind: card.kind,
            title: card.title.clone(),
            text: body.clone(),
            clients: card.clients.clone(),
            back: vec![],
        };
        // An existing shared copy belongs to the project. Undo must leave it alone.
        let same = self.project_cards(place).any(|c| {
            c.by.is_none()
                && c.hows.contains(&How::Note)
                && self.first(c).gist.same == item.gist.same
        });
        let changed = (|| {
            if !same {
                work.add_note(&dir, &want)?;
            }
            for i in &card.items {
                work.remove(&self.items[*i])?;
            }
            Ok(())
        })();
        let token = work.finish(kept, changed)?;
        self.again();
        Ok(Done { token, ..Default::default() })
    }
}

impl Work<'_> {
    fn finish(self, kept: Kept, made: Result<(), String>) -> Result<Option<String>, String> {
        if self.back.is_empty() {
            return made.map(|_| None);
        }
        match made.and_then(|()| self.index.keep(kept, self.back.clone())) {
            Ok(token) => Ok(Some(token)),
            Err(e) => {
                take_back(&self.back, &mut Done::default())?;
                Err(e)
            }
        }
    }
}
