const contents = document.querySelector('.post-contents');
const headings = document.querySelectorAll('.blog-post .page__content h2[id]');
if (headings.length > 1) {
  const list = contents.querySelector('ul');
  for (const heading of headings) {
    const item = document.createElement('li');
    const link = document.createElement('a');
    link.href = '#' + encodeURIComponent(heading.id);
    link.textContent = heading.textContent.trim();
    item.append(link);
    list.append(item);
  }
  contents.hidden = false;
}
