---
title: Spec sites move from Astro and Starlight to Hugo
description: Specification for building Promptlings spec sites with Hugo instead of Astro and Starlight, built with both stacks so the two can be compared directly.
type: docs
toc: false
cascade:
  type: docs
---

<div class="status-row">{{< share-button >}}</div>

<p class="context">Promptlings ships agents and skills that write specifications as small local websites, so a reviewer can read, try and comment on a proposal before anything is built. Spec Master and spec delivery build those sites with Astro and Starlight today. On a machine short of memory the Astro build stalls, and the reviewer gets no site at all. Moving the sites to Hugo makes the build fast and light, as long as nothing the reviewer relies on is lost on the way.</p>

<p class="outcome">Spec sites build in about two seconds in about 150 MB with Hugo, and look and behave as they do on Astro and Starlight today. This page is built both ways, so you can compare the two builds directly. Four differences remain, and none of them changes what a reviewer sees beyond a few code colours.</p>

{{< build-animation >}}

<ol class="moves">
<li>Hugo replaces Astro, pinned per site through npm as today, with Starlight's look carried over as Hugo templates and the same CSS.</li>
<li>The interactive components become Hugo shortcodes with the same plain JavaScript, and the comment client is reused through a small configuration shim.</li>
<li>Spec delivery never waits on free memory before a build. It builds locally, or on an approved remote runner when the host's environment memory records one.</li>
<li>The guidance in spec delivery, design writing, Spec Master, the factory skill and the install docs names Hugo as the default.</li>
</ol>

<div class="ask"><p><strong>Decision sought.</strong> Compare the two builds, approve the move and answer two questions: whether to keep the right-hand contents list, and what to do with Hextra now that Starlight's look is carried over. The recommendations are to turn the list off and to drop Hextra.</p></div>

<div class="scope">
<div class="scope-in"><p><strong>In scope</strong></p><p>The default stack the guidance names, the site template it describes (configuration, layouts, shortcodes, the comment shim and the local server), the build rule for memory and remote runners, and the docs that mention Astro or Starlight.</p></div>
<div class="scope-out"><p><strong>Out of scope</strong></p><p>Rspress, rebuilding sites already written with Astro, any change to the review store, the Share flow or the watcher, and runner tooling itself: how a runner is provisioned stays in each environment's memory.</p></div>
</div>

{{< howto >}}

## Compare the two builds

Both links serve this specification. One is built by Astro and Starlight, the other by Hugo from the same text and the same stylesheets. Both read and write the same comment store, so a note or answer left on one shows on the other after a reload. The page text is written twice, once as MDX and once as Markdown with shortcodes, which is the conversion this move asks every future spec to use.

<ol class="card-grid builds" aria-label="The two builds of this specification">
<li class="card"><p class="card-title">Astro and Starlight</p><p><a href="http://127.0.0.1:4693/">127.0.0.1:4693</a>, built in 11.8 to 23.1 seconds with a 485 to 581 MB peak across two runs.</p></li>
<li class="card here"><p class="card-title">Hugo<span class="chip chip-here">You are here</span></p><p><a href="http://127.0.0.1:4793/">127.0.0.1:4793</a>, built in 1.1 to 1.8 seconds with a 49 to 151 MB peak across four runs.</p></li>
</ol>

Revision 1 compared against Hextra with its default look, so most of the differences it showed were configuration, not limits of Hugo. They are gone: the Hugo build uses Starlight's header, sidebar, contents list, tabs, asides, code frames, fonts, widths and 404 page, and pixel comparisons of the same states differ only in anti-aliasing.

## What still differs

These are the differences left after carrying Starlight's look over. Anything not listed should look and behave the same on both builds; a difference you find that is not here is a defect in the Hugo build.

<ol class="card-grid diffs" aria-label="Remaining differences">
<li class="card"><p class="card-title">Some code colours<span class="chip chip-changed">Visible</span></p><p>Hugo's highlighter splits code into tokens differently from the one Astro uses, so a few words take another colour from the same Night Owl palette. In a shell block, for example, <code>fill</code> is blue on Hugo and plain text on Astro.</p></li>
<li class="card"><p class="card-title">Code block features<span class="chip chip-opt">Authoring</span></p><p>A Hugo code block hook writes the same frame, file tab, terminal frame and copy button. Expressive Code's other features, such as line markers, diff marks and collapsed sections, are not carried over; no current spec uses them.</p></li>
<li class="card"><p class="card-title">Callout syntax<span class="chip chip-opt">Authoring</span></p><p>Callouts are written as Markdown alerts, such as <code>&gt; [!NOTE]</code>, instead of <code>:::note</code>. Note and important show as note, tip as tip, warning as caution, and caution as danger, so each of Starlight's four styles is reachable.</p></li>
<li class="card"><p class="card-title">Components as shortcodes<span class="chip chip-opt">Authoring</span></p><p>Tabs, decisions, acceptance and the animations are written as shortcodes, such as <code>{{</* tabs */>}}</code>, instead of imported components. Their markup, script and styling are the same, so the page does not change.</p></li>
</ol>

## Why move

The same two pages, one with every component, were built with each stack on this machine from an empty cache.

<ol class="card-grid" aria-label="Build measurements">
<li class="card"><p class="card-title">Astro and Starlight</p><p>11.8 to 23.1 seconds and a 485 to 581 MB peak across two runs for two pages, with Sharp, Vite and the Starlight integrations all loaded. When memory is short, this is the build that stalls.</p></li>
<li class="card"><p class="card-title">Hugo, cold</p><p>1.1 to 1.8 seconds and a 49 to 151 MB peak across four runs, including the one esbuild step that bundles the comment client.</p></li>
<li class="card"><p class="card-title">Hugo, warm</p><p>1.0 second and 113 MB. Hugo itself reports 0.5 to 1.1 seconds of that; the rest is process start.</p></li>
</ol>

The stall itself was not reproduced here, because this machine had memory to spare. The case rests on the measured gap: Even pairing the slowest Hugo run with the fastest Astro run, Hugo needs at most about a third of the memory and a sixth of the time.

## Building without a memory gate

Some sessions have been checking free memory before a build and waiting when it was low, so the site never appeared. Nothing in Promptlings asks for that check, and the guidance will forbid it.

<ol class="card-grid" aria-label="Where a spec site is built">
<li class="card"><p class="card-title">No memory gate</p><p>Spec delivery never checks or waits on local free memory before a build. At about 150 MB, a Hugo build fits wherever the agent itself runs.</p></li>
<li class="card"><p class="card-title">Remote runner when one is approved</p><p>When the host's environment memory records an approved remote runner, the skill may build the static site there, copy the output back, serve it locally with commenting unchanged, then tear the remote resource down and confirm it is gone.</p></li>
<li class="card"><p class="card-title">Local build otherwise</p><p>With no approved runner recorded, the site is built locally. Runner details, such as its scripts and names, stay in that environment's memory, not in Promptlings.</p></li>
</ol>

## Decisions

Two choices are yours. The cards after them record what the prototype and the source already settled.

{{< decision-card qid="table-of-contents" recommended="off-by-default" >}}
<p>Both builds can show an "On this page" list of h2 headings on the right, and the current sample site does. The design writing guidance already says a spec has one contents list, on the left, and no right-hand list. Turning it off by default follows the guidance and gives the text more width. It also removes the "On this page" bar shown under the header on a phone.</p>
{{< /decision-card >}}

{{< decision-card qid="theme-shell" recommended="drop-hextra" >}}
<p>To match Starlight, the Hugo build replaces every Hextra layout with Starlight's markup and styles, so Hextra no longer draws anything you see. Keeping it as the named theme follows the original choice but carries a theme that does nothing, and its upgrades could break the overrides. Dropping it leaves Hugo with the carried-over Starlight templates, which are MIT licensed. Hextra's own header, sidebar and tabs remain possible, at the cost of the look changing.</p>
{{< /decision-card >}}

<div class="card-grid decided">
<section class="card"><p class="card-title">Pinned per site<span class="chip">Decided from source</span></p><p>Each site pins npm <code>hugo-extended</code> 0.170.0, which downloads the Hugo binary. If Hextra is kept, it is copied at git tag v0.13.0 under <code>themes</code>, because Hugo modules would need Go, which is not installed.</p></section>
<section class="card"><p class="card-title">Starlight look carried over<span class="chip">Decided from source</span></p><p>The header, sidebar, contents list, tabs, asides, code frames and 404 page are Hugo templates that emit Starlight's markup, with its CSS and fonts copied from the pinned package. The spec CSS applies unchanged.</p></section>
<section class="card"><p class="card-title">Comment client reused<span class="chip">Decided from source</span></p><p>The starlight-annotations client and server are plain JavaScript. A two-line import change reads a static <code>config.js</code>, and a Hugo page replaces All comments.</p></section>
<section class="card"><p class="card-title">Local server kept<span class="chip">Decided from source</span></p><p><code>serve.mjs</code> changes by seven lines, serving <code>public</code> instead of <code>dist</code>. The store, Share and watcher contract are untouched.</p></section>
</div>

## How the move is made

The guidance changes in the order a new spec site is built.

<div class="stepped" data-stepped>
<div class="stepped-controls" hidden>
<button type="button" data-act="prev">Previous</button>
<button type="button" data-act="next">Next</button>
<button type="button" data-act="all">Show all</button>
<button type="button" data-act="reset">Start</button>
<span class="step-status" aria-live="polite"></span>
</div>
<ol class="step-track">
<li class="step-node" data-step="1"><a href="#step-install">Install</a></li>
<li class="step-node" data-step="2"><a href="#step-configure">Configure</a></li>
<li class="step-node" data-step="3"><a href="#step-components">Components</a></li>
<li class="step-node" data-step="4"><a href="#step-commenting">Commenting</a></li>
<li class="step-node" data-step="5"><a href="#step-build-serve">Build and serve</a></li>
</ol>
<ol class="step-cards">
<li class="step-card" data-step="1" id="step-install"><p class="card-title">Install</p><p><code>npm install</code> fetches the pinned <code>hugo-extended</code> and the comment package. The Starlight templates, CSS and fonts come with the site template.</p></li>
<li class="step-card" data-step="2" id="step-configure"><p class="card-title">Configure</p><p><code>hugo.yaml</code> sets the title, unsafe HTML for inline markup and no RSS, sitemap or taxonomies. Pages default to dark, and bounded corrections set <code>sidebar.hide</code>.</p></li>
<li class="step-card" data-step="3" id="step-components"><p class="card-title">Components</p><p>Stepped controls, option buttons, matrices, mock pages, animations, decisions and acceptance are shortcodes whose markup and script match the current components, so the spec CSS applies unchanged.</p></li>
<li class="step-card" data-step="4" id="step-commenting"><p class="card-title">Commenting</p><p>A head partial bundles the comment client with Hugo's esbuild, the shim supplies its configuration, and the All comments page loads the overview script.</p></li>
<li class="step-card" data-step="5" id="step-build-serve"><p class="card-title">Build and serve</p><p><code>npx hugo</code> writes <code>public</code> locally, or on an approved remote runner whose output is copied back, and <code>node serve.mjs</code> serves it with the store, answers and Share endpoints on 127.0.0.1 as today.</p></li>
</ol>
</div>

<ul class="req-list">
<li>spec-delivery <code>SKILL.md</code>, <code>collaborative-review.md</code> and <code>spec-template.md</code> describe the Hugo build, the comment shim, <code>public</code> as the served folder, the ban on memory gates and the remote runner rule.<span class="req-why">These are the steps an agent follows to build and serve a site.</span></li>
<li>design-writing <code>SKILL.md</code>, <code>html-specifications.md</code> and <code>specification.md</code> name Hugo as the default format and shortcodes as the component form.<span class="req-why">They set the format every specification starts from.</span></li>
<li><code>spec-master.agent.md</code> and the factory skill name the new default.<span class="req-why">They repeat the default and would otherwise contradict the skills.</span></li>
<li><code>README.md</code> and <code>docs/installation.md</code> mention Hugo where they mention Astro.<span class="req-why">Readers learn the stack from them.</span></li>
</ul>

## Acceptance

Each criterion is shown by a journey in its record form. Delivery runs them on this machine against a site built from the updated guidance. None needs cloud resources.

{{< acceptance >}}

## Other opportunities and changelog

<details class="disclosure">
<summary>Opportunities not selected</summary>
<p>Rebuild existing Astro spec sites on Hugo. They keep working as they are, so nothing requires it.</p>
<p>Add a spec build command to a remote runner's own tooling. That belongs to the environment that owns the runner.</p>
<p>These are reference only. Approving this specification does not schedule them.</p>
</details>

<details class="disclosure">
<summary>Evidence notes</summary>
<p>The build figures come from the same two pages built cold and warm on this machine, sampling the peak working set of the build process tree.</p>
<p>The carried-over look was checked by capturing the same states of a sample spec on both stacks at 1440 by 900 and 375 pixels in both themes and comparing them pixel by pixel. The 404 page matched exactly; the rest differed in anti-aliasing and the code colours listed above.</p>
<p>The bundled Starlight files contain external URLs in comments and fallbacks, but no external request was seen while the pages were captured.</p>
</details>

<details class="disclosure">
<summary>Changelog</summary>
<p>Revision 3: the build figures are now the measured ranges across repeated runs instead of single runs, and the comparison sentence now pairs the slowest Hugo run with the fastest Astro run, which gives about a third of the memory rather than a quarter. Nothing else changed.</p>
<p>Revision 2: this page is now built by both stacks, replacing the screenshot grid. Starlight's look was carried over into the Hugo build after you pointed out that revision 1 compared against Hextra's defaults, which removed most of the listed differences, the code block frames question and the native look question. The memory gate ban and the remote runner rule were added, and a remote build runner left the out of scope list. The Hextra question replaces the two removed ones.</p>
<p>Revision 1: first draft for review.</p>
</details>

{{< discussion >}}

{{< review-client >}}

<p class="close">Open: answer the contents list and Hextra questions, then approve the move.</p>
