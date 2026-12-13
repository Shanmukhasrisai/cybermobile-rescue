<!-- LOVABLE:BEGIN -->

> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

<!-- LOVABLE:END -->

- Keep artifact publication, deletion, and compensation in `app/artifacts.py`; all paths use database-backed lifecycle/digest locks so concurrent processes cannot remove live shared blobs.
- Run package parsers through the bounded disposable worker in `app/parser_runner.py`; request handlers must not parse archives in-process because they can stall other requests.
- Audit custody and dynamic mutations using the same transaction cursor as their writes so failures cannot leave unaudited committed changes.
- Render standalone reports with `report_export_base.html` and inline repository CSS, keeping the application shell out of downloaded files.
- Compute mapped-test completion through `mapped_coverage`; blocked cases are not execution and N/A cases are excluded from the applicable denominator.
