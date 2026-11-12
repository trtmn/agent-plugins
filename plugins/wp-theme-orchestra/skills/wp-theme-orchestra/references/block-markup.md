# Block markup

Templates and parts are HTML files where every block is delimited by HTML comments. Get the delimiters right or the editor shows "invalid content" and the front end renders untranslated markup.

## Delimiters

| Form | Example |
|---|---|
| Opening | `<!-- wp:paragraph {"align":"wide"} -->` |
| Closing | `<!-- /wp:paragraph -->` |
| Self-closing (dynamic blocks) | `<!-- wp:post-content /-->` |

Rules:

1. Core blocks omit the `core/` namespace: `wp:paragraph`, never `wp:core/paragraph`. Third-party and theme blocks keep theirs: `wp:acme/hero`.
2. A dynamic block is **self-closing only when it renders no inner blocks**. Leaf dynamic blocks have no saved HTML and take the `/-->` form: `<!-- wp:post-title {"level":1} /-->`. Dynamic **containers** keep their children and must be paired.
3. Static blocks must wrap exactly the HTML their `save()` produces. Whitespace inside counts.
4. Attributes are a JSON object on the opening delimiter. Omit it entirely when empty.
5. A block's inner blocks live between its delimiters, each fully delimited themselves.

## A template

`templates/single.html`

```html
<!-- wp:template-part {"slug":"header"} /-->

<!-- wp:group {"tagName":"main","layout":{"type":"constrained"}} -->
<main class="wp-block-group">

  <!-- wp:post-title {"level":1} /-->

  <!-- wp:group {"layout":{"type":"flex","flexWrap":"nowrap"}} -->
  <div class="wp-block-group">
    <!-- wp:post-date {"format":"F j, Y"} /-->
    <!-- wp:post-terms {"term":"category"} /-->
  </div>
  <!-- /wp:group -->

  <!-- wp:post-featured-image {"aspectRatio":"16/9","isLink":false} /-->

  <!-- wp:post-content {"layout":{"type":"constrained"}} /-->

  <!-- wp:post-terms {"term":"post_tag"} /-->

</main>
<!-- /wp:group -->

<!-- wp:template-part {"slug":"footer"} /-->
```

Note: `post-title`, `post-date`, `post-terms`, `post-featured-image`, `post-content`, `template-part` are all dynamic — self-closing, and they carry no inner HTML.

**Do not pass `tagName` to `template-part` when the part already contains its own landmark.** `parts/header.html` starting with `<header>` plus `{"tagName":"header"}` produces `<header>` inside `<header>`: axe reports `landmark-no-duplicate-banner` and `landmark-banner-is-top-level`. The part owns the landmark; the invocation just places it.

## A template part

`parts/header.html`

```html
<!-- wp:group {"tagName":"header","align":"full","style":{"spacing":{"padding":{"top":"var:preset|spacing|md","bottom":"var:preset|spacing|md"}}},"layout":{"type":"constrained"}} -->
<header class="wp-block-group alignfull" style="padding-top:var(--wp--preset--spacing--md);padding-bottom:var(--wp--preset--spacing--md)">

  <!-- wp:group {"layout":{"type":"flex","justifyContent":"space-between","flexWrap":"wrap"}} -->
  <div class="wp-block-group">
    <!-- wp:site-title {"level":0} /-->
    <!-- wp:navigation {"overlayMenu":"mobile"} /-->
  </div>
  <!-- /wp:group -->

</header>
<!-- /wp:group -->
```

Two things to notice:

- The JSON attribute uses `var:preset|spacing|md`; the `style` attribute WordPress generates uses `var(--wp--preset--spacing--md)`. **Both are correct — they are different contexts.** Do not "fix" one into the other.
- `site-title` and `navigation` are dynamic: self-closing, and `navigation` takes no inner markup.

## A query loop

```html
<!-- wp:query {"queryId":1,"query":{"perPage":6,"pages":0,"offset":0,"postType":"post","order":"desc","orderBy":"date","inherit":false},"layout":{"type":"default"}} -->
<div class="wp-block-query">

  <!-- wp:post-template {"layout":{"type":"grid","columnCount":3}} -->
    <!-- wp:post-featured-image {"isLink":true,"aspectRatio":"4/3"} /-->
    <!-- wp:post-title {"isLink":true,"level":2} /-->
    <!-- wp:post-excerpt {"moreText":"Read more"} /-->
  <!-- /wp:post-template -->

  <!-- wp:query-no-results -->
    <!-- wp:paragraph -->
    <p>Nothing here yet.</p>
    <!-- /wp:paragraph -->
  <!-- /wp:query-no-results -->

  <!-- wp:query-pagination {"layout":{"type":"flex","justifyContent":"space-between"}} -->
    <!-- wp:query-pagination-previous /-->
    <!-- wp:query-pagination-numbers /-->
    <!-- wp:query-pagination-next /-->
  <!-- /wp:query-pagination -->

</div>
<!-- /wp:query -->
```

Which is which:

| Leaf — self-closing | Container — paired, keeps children |
|---|---|
| `template-part`, `post-title`, `post-date`, `post-content`, `post-excerpt`, `post-featured-image`, `post-terms`, `site-title`, `query-title`, `query-pagination-previous`, `query-pagination-numbers`, `query-pagination-next` | `query`, `post-template`, `query-no-results`, `query-pagination`, `comments`, `navigation` |

Getting this wrong is silent: a self-closed `query` renders an empty loop, and a self-closed `query-no-results` renders nothing at all.

## Inline styles

`style` attributes WordPress writes use CSS variables. When hand-writing markup, mirror that form:

```html
<p class="has-text-color has-brand-color" style="font-size:var(--wp--preset--font-size--h3)">…</p>
```

Preset classes: `.has-{slug}-color`, `.has-{slug}-background-color`, `.has-{slug}-font-size`. Using the class without the matching preset defined in `theme.json` gives a class with no rule behind it.

## Validation

`scripts/validate-theme.mjs` parses every `.html` file, checks delimiter balance, verifies each `wp:` name is a registered block, and fails on PHP tags inside templates.
