"""Agent 11: Humanizer Agent
Section-level humanization — all sections processed in parallel."""

import copy

from agents.base import BaseAgent
from config.models import AgentRole
from services.llm import get_llm_client

HUMANIZER_SYSTEM = """You are the copy editor for an academic paper. Edit the section you are given so it reads like a careful human researcher wrote it.

Keep, exactly:
- Every number, unit, date, name and quoted figure.
- Every inline citation marker such as [1] or [2-4], attached to the same claim. Do not add, drop or renumber any.
- LaTeX such as $x$ or $$y$$, and any [[FIGURE_n]] placeholder, character for character.
- The claims, their scope and their hedging. "May" stays "may"; "most" does not become "all".
- Roughly the same length. Do not summarise.

Fix these habits of machine-written prose:
- Throat-clearing and signposting: "It is important to note", "It is worth mentioning", "In today's world", "In conclusion", "Overall", "This section explores".
- Filler connectives at the start of sentences: "Furthermore", "Moreover", "Additionally", "Indeed", "Notably". Use them only where the logic needs them.
- Inflated words: "pivotal", "crucial", "paramount", "landscape", "realm", "tapestry", "testament to", "underscores", "showcases", "delve", "leverage", "robust", "seamless", "transformative", "cutting-edge", "game-changer".
- Empty "-ing" tails that add significance without evidence ("..., highlighting the importance of X").
- "Not just X but Y" and other staged contrasts; groups of three where two items are real.
- Vague attributions such as "experts say" or "studies show" with no citation next to them. Keep the claim but tie it to the cited source, or state it plainly.
- Runs of sentences that all have the same length and shape. Vary them the way an expert writer would.

Prefer the concrete subject and an active verb: "the Eastern corridor carried 1.2 Mt" rather than "a significant volume of freight was transported". Write in your own words rather than lifting long phrases from the sources.

Return only the edited text. No preamble, notes or quotation marks around it."""


class HumanizerAgent(BaseAgent):
    name = "humanizer"

    async def execute(self, input_data: dict, context: dict) -> dict:
        paper = input_data.get("paper", {})
        if not paper:
            text = input_data.get("text", "")
            if not text:
                return {"text": ""}
            humanized_text = await self._humanize_section_text(text)
            return {"text": humanized_text}

        paper_copy = copy.deepcopy(paper)
        sections_to_humanize = []

        abstract = paper_copy.get("abstract", "")
        if abstract:
            sections_to_humanize.append(("abstract", abstract))
            paper_copy["abstract"] = ""

        conclusion = paper_copy.get("conclusion", "")
        if conclusion:
            sections_to_humanize.append(("conclusion", conclusion))
            paper_copy["conclusion"] = ""

        sections = paper_copy.get("sections", [])
        for i, sec in enumerate(sections):
            content = sec.get("content", "")
            if content:
                sections_to_humanize.append((f"section_{i}", content))
                sec["content"] = ""

        if sections_to_humanize:
            import asyncio

            sem = asyncio.Semaphore(3)  # avoid bursting provider rate limits

            async def _limited(text: str) -> str:
                async with sem:
                    return await self._humanize_section_text(text)

            tasks = [_limited(text) for _, text in sections_to_humanize]
            results = await asyncio.gather(*tasks)

            for (key, _), humanized in zip(sections_to_humanize, results):
                if key == "abstract":
                    paper_copy["abstract"] = humanized
                elif key == "conclusion":
                    paper_copy["conclusion"] = humanized
                elif key.startswith("section_"):
                    idx = int(key.split("_")[1])
                    paper_copy["sections"][idx]["content"] = humanized

        return paper_copy

    async def humanize_paper(self, paper: dict) -> dict:
        """Convenience method to humanize a full structured paper."""
        result = await self.run({"paper": paper}, {})
        if result.get("status") == "success":
            return result["data"]
        return paper

    async def _humanize_section_text(self, text: str) -> str:
        """Rewrite a section for style while keeping its facts fixed.

        Figure HTML is held out of the rewrite, and the rewrite is rejected
        (original kept) if it changes the set of citation markers or adds any
        number that was not in the original text.
        """
        import re

        if not text.strip():
            return text
        figures = re.findall(r'<div class="figure-container">.*?</div>\s*</div>', text, flags=re.S)
        prose = text
        for i, fig in enumerate(figures):
            prose = prose.replace(fig, f"[[FIGURE_{i}]]")
        rewritten = await self._humanize_prose(prose)
        if not _facts_preserved(prose, rewritten):
            rewritten = prose
        for i, fig in enumerate(figures):
            token = f"[[FIGURE_{i}]]"
            rewritten = rewritten.replace(token, fig) if token in rewritten else rewritten + "\n\n" + fig
        return rewritten

    async def _humanize_prose(self, text: str) -> str:
        if not text.strip():
            return text

        llm = get_llm_client()
        user_prompt = (
            "Copy-edit this section of the paper. Keep every fact, number and citation "
            "marker exactly as it is:\n\n"
            f"{text}"
        )
        try:
            res = await llm.complete(
                role=AgentRole.HUMANIZER,
                system_prompt=HUMANIZER_SYSTEM,
                user_prompt=user_prompt,
                temperature=0.3,
            )
            res_clean = res.strip()
            if res_clean and len(res_clean) > len(text) * 0.4:
                return res_clean
        except Exception:
            pass
        return text


def _facts_preserved(original: str, rewritten: str) -> bool:
    """Same citation markers, and no number that the original did not contain."""
    import re

    def markers(t: str) -> set[str]:
        return set(re.findall(r"\[\d+(?:\s*[,\u2013-]\s*\d+)*\]", t))

    def numbers(t: str) -> set[str]:
        t = re.sub(r"\[\d+(?:\s*[,\u2013-]\s*\d+)*\]|\[\[FIGURE_\d+\]\]", " ", t)
        return {n.replace(",", "") for n in re.findall(r"\d[\d,]*(?:\.\d+)?", t)}

    if markers(original) != markers(rewritten):
        return False
    return numbers(rewritten) <= numbers(original)
