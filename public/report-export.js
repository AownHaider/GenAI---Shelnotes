'use strict';

function findingsExport(study) {
  const title = study.title.trim() || 'Untitled study';
  const slug = title.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80) || 'shelfnotes';
  const blocks = [];
  const heading = (text, level = 2) => blocks.push({type:'heading', text, level});
  const paragraph = text => { if (text) blocks.push({type:'paragraph', text}); };
  const list = items => { if (items?.length) blocks.push({type:'list', items}); };
  const table = (headers, rows) => blocks.push({type:'table', headers, rows});
  const labeledList = (title, items) => { heading(title, 4); list(items?.length ? items : ['None recorded.']); };
  const dimensions = ['Clarity', 'Appeal', 'Credibility'];
  const completed = report => report?.persona_results?.filter(item => item.status === 'completed') || [];
  const average = (report, label) => {
    const scores = completed(report).map(item => item[label.toLowerCase() + '_score']).filter(Number.isFinite);
    return scores.length ? (scores.reduce((sum, value) => sum + value, 0) / scores.length).toFixed(2) : 'N/A';
  };
  const variants = study.variants?.length ? study.variants : [{
    id:'A', label:'Design A', image_data_url:study.image?.src || study.imageDataUrl,
    report:study.report, status:study.status, humanRatings:study.humanRatings,
    human_comparison:study.humanComparison, humanComparisonCurrent:study.humanComparisonCurrent,
  }];
  const designTitle = variant => variant.label && variant.label !== 'Design ' + variant.id
    ? 'Design ' + variant.id + ' · ' + variant.label : 'Design ' + variant.id;
  const studyDate = new Date(study.createdAt);

  heading('Study Brief & Panel Snapshot');
  list([
    'Study date (UTC): ' + (Number.isNaN(studyDate.valueOf()) ? 'Unavailable' : studyDate.toISOString().slice(0,10)),
    'Product category: ' + study.category,
    ...(study.target_shopper ? ['Target shopper: ' + study.target_shopper] : []),
    'Founder’s intended message: ' + study.intent,
  ]);
  for (const profile of study.profiles) {
    heading(profile.name, 3);
    list(['Priority: ' + profile.role, 'Buying goal: ' + profile.goal,
      'Checks first: ' + profile.first, 'Reason for doubt: ' + profile.doubt]);
  }

  if (variants.length > 1) {
    heading('Multi-Design A/B Scoreboard');
    const comparison = study.multi_design_comparison;
    table(['Measure', ...variants.map(designTitle)], [
      ['Votes', ...variants.map(variant => comparison?.vote_counts?.[variant.id] ?? 'Pending')],
      ...dimensions.map(label => [label + ' (1–5)', ...variants.map(variant => average(variant.report, label))]),
    ]);
    if (comparison) {
      paragraph('Winning design: ' + designTitle(variants.find(variant => variant.id === comparison.winner_variant_id) ||
        {id:comparison.winner_variant_id}));
      paragraph(comparison.executive_verdict);
      if (comparison.tied_variant_ids?.length) paragraph('Tied votes: ' + comparison.tied_variant_ids.join(', ') +
        '. The tie is resolved by rating averages, then design order.');
      labeledList('When each design wins', comparison.when_each_wins);
      heading('Individual votes', 3);
      for (const vote of comparison.persona_votes) {
        list([vote.persona_name + ' voted for Design ' + vote.winning_variant_id + ': ' + vote.reason +
          ' Trade-off: ' + vote.tradeoff_noted]);
      }
    } else paragraph('Forced-choice voting results are pending.');
  }

  heading('Design Findings');
  for (const variant of variants) {
    const label = designTitle(variant);
    heading(label, 3);
    if (/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(variant.image_data_url || '')) {
      blocks.push({type:'image', src:variant.image_data_url, caption:label});
    }
    const report = variant.report;
    if (report) {
      labeledList('Stage 1 · Visible claims', report.extraction?.visible_claims);
      labeledList('Stage 1 · Prominent text', report.extraction?.prominent_text);
      labeledList('Stage 1 · Design cues', report.extraction?.design_cues);
      labeledList('Stage 1 · Unclear details', report.extraction?.unclear_details);
      heading('Stage 2 · Shopper evaluations', 4);
      paragraph(completed(report).length + ' of 5 simulated shoppers completed their evaluation.');
      for (const item of report.persona_results || []) {
        heading(item.persona_name, 5);
        if (item.status !== 'completed') {
          paragraph('Evaluation failed. ' + (item.error_message?.split(' Response excerpt:')[0] || 'No completed evaluation.'));
          continue;
        }
        table(['Rating (1–5)', 'Score', 'Cited visual cue'], dimensions.map(rating => {
          const key = rating.toLowerCase();
          return [rating, item[key + '_score'] ?? 'N/A', item[key + '_cue'] || 'No cue recorded.'];
        }));
        list([
          ['First impression', item.caught_eye], ['Perceived promise', item.perceived_product_and_promise],
          ['What supports or weakens it', item.supports_or_weakens_promise], ['Reason to consider or reject', item.consider_or_reject_reason],
        ].filter(([,quote]) => quote).map(([name,quote]) => name + ': “' + quote + '”'));
      }
      heading('Stage 3 · Intent alignment', 4);
      paragraph(report.comparison?.intent_vs_perception_summary || 'No comparison was saved.');
      labeledList('Suggested revisions', report.comparison?.suggested_revisions);
    } else paragraph('No completed design report is available.');

    const human = variant.humanRatings || variant.human_comparison;
    if (human?.participant_count > 0) {
      heading('Simulated vs. Human Comparison', 4);
      table(['Average (1–5)', completed(report).length + ' AI shoppers', human.participant_count + ' human submissions'],
        dimensions.map(rating => {
          const score = human['avg_' + rating.toLowerCase()];
          return [rating, average(report, rating), Number.isFinite(score) ? score.toFixed(2) : 'N/A'];
        }));
      const summary = variant.humanComparisonCurrent === false ? null : variant.human_comparison;
      if (summary) {
        if (summary.themed_response_count < human.participant_count) {
          paragraph('Themes reflect the latest ' + summary.themed_response_count + ' responses. Averages use all submissions.');
        }
        labeledList('Human themes and sample quotes', summary.themes?.map(theme =>
          theme.theme + ' (' + theme.count + '): “' + theme.sample_quote + '”'));
        labeledList('Agreements', summary.ai_vs_human_agreements);
        labeledList('Differences', summary.ai_vs_human_differences);
      } else paragraph('The qualitative comparison is pending or needs a refresh in Findings.');
    }
  }
  if (study.focus_group_turns?.length) {
    heading('Focus Group Q&A Transcript');
    for (const turn of study.focus_group_turns) {
      heading('Founder · ' + turn.target_label, 3);
      paragraph(turn.question);
      list(turn.replies.map(reply => reply.persona_name + ': “' + reply.response + '”' +
        (reply.visual_cue_referenced ? ' On pack: ' + reply.visual_cue_referenced : '')));
    }
  }
  return {title, filename:slug + '-findings.md', blocks};
}

function findingsMarkdown({title, blocks}) {
  const text = value => String(value).replace(/\s+/g, ' ').trim()
    .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    .replace(/[\\`*_{}\[\]#|~]/g, '\\$&').replace(/^([-+]|\d+[.)])(?= )/, '\\$&');
  const content = blocks.flatMap(block => {
    if (block.type === 'heading') return ['#'.repeat(block.level) + ' ' + text(block.text)];
    if (block.type === 'paragraph') return [text(block.text)];
    if (block.type === 'list') return [block.items.map(item => '- ' + text(item)).join('\n')];
    if (block.type === 'table') {
      const row = values => '| ' + values.map(text).join(' | ') + ' |';
      return [[row(block.headers), row(block.headers.map(() => '---')), ...block.rows.map(row)].join('\n')];
    }
    return [];
  });
  return ['# ' + text(title), ...content].join('\n\n') + '\n';
}

function findingsPrintHtml({title, blocks}) {
  const text = value => String(value).replace(/[&<>"']/g, char =>
    ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[char]);
  const content = blocks.map(block => {
    if (block.type === 'heading') return `<h${block.level}>${text(block.text)}</h${block.level}>`;
    if (block.type === 'paragraph') return '<p>' + text(block.text) + '</p>';
    if (block.type === 'list') return '<ul>' + block.items.map(item => '<li>' + text(item) + '</li>').join('') + '</ul>';
    if (block.type === 'image') return `<figure><img src="${text(block.src)}" alt="${text(block.caption)} packaging"><figcaption>${text(block.caption)}</figcaption></figure>`;
    const headers = block.headers.map(header => '<th scope="col">' + text(header) + '</th>').join('');
    const rows = block.rows.map(row => '<tr>' + row.map(cell => '<td>' + text(cell) + '</td>').join('') + '</tr>').join('');
    return '<table><thead><tr>' + headers + '</tr></thead><tbody>' + rows + '</tbody></table>';
  }).join('\n');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
    <title>${text(title)} · ShelfNotes Findings</title><style>
    @page { margin: 16mm; }
    html { color: #22201c; background: #fff; font: 11pt/1.45 Arial, sans-serif; }
    body { max-width: 820px; margin: 28px auto; padding: 0 16px; overflow-wrap: anywhere; }
    h1, h2, h3, h4, h5 { font-family: Georgia, "Times New Roman", serif; line-height: 1.2; break-after: avoid; }
    h1 { font-size: 28pt; margin: 4pt 0 14pt; }
    h2 { font-size: 19pt; border-top: 1px solid #dcd5c5; padding-top: 10pt; margin-top: 18pt; }
    h3 { font-size: 15pt; } h4 { font-size: 12pt; } h5 { font-size: 11pt; }
    p, li, td, th { orphans: 2; widows: 2; }
    li { margin-block: 3pt; } .eyebrow { font-size: 9pt; color: #615e53; letter-spacing: .1em; }
    table { width: 100%; border-collapse: collapse; margin: 8pt 0 12pt; font-size: 10pt; }
    thead { display: table-header-group; } tr, figure { break-inside: avoid; }
    th, td { padding: 5pt; border-bottom: 1px solid #dcd5c5; text-align: left; vertical-align: top; }
    figure { margin: 8pt 0 12pt; border: 1px solid #dcd5c5; padding: 8pt; }
    img { display: block; width: auto; max-width: 100%; max-height: 43mm; object-fit: contain; }
    figcaption { margin-top: 4pt; font-size: 9pt; color: #615e53; }
    @media print { body { max-width: none; margin: 0; padding: 0; } }
    </style></head><body><main><p class="eyebrow">SHELFNOTES · RESEARCH FINDINGS</p><h1>${text(title)}</h1>${content}</main></body></html>`;
}

function downloadFindingsMarkdown(study) {
  const report = findingsExport(study);
  const url = URL.createObjectURL(new Blob([findingsMarkdown(report)], {type:'text/markdown;charset=utf-8'}));
  const link = document.createElement('a');
  link.href = url;
  link.download = report.filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function printFindings(study) {
  const popup = window.open('', '_blank');
  if (!popup) throw new Error('Allow pop-ups for ShelfNotes to open the print report.');
  popup.opener = null;
  popup.document.open();
  popup.document.write(findingsPrintHtml(findingsExport(study)));
  popup.document.close();
  await Promise.all([...popup.document.images].map(image => image.decode().catch(() => undefined)));
  if (!popup.closed) {
    popup.focus();
    popup.print();
  }
}
