const search = document.querySelector('.blog-search');
const input = search.querySelector('input');
const count = document.getElementById('post-count');
const empty = document.querySelector('.blog-empty');
const posts = Array.from(document.querySelectorAll('#blog-posts > li'), row => ({
  row,
  text: (row.textContent + ' ' + row.dataset.tags).toLowerCase()
}));

function filterPosts() {
  const words = input.value.toLowerCase().trim().split(/\s+/);
  let matches = 0;
  for (const { row, text } of posts) {
    row.hidden = !words.every(word => text.includes(word));
    if (!row.hidden) matches++;
  }
  count.textContent = matches + (matches === 1 ? ' post' : ' posts');
  empty.hidden = matches > 0 || !input.value.trim();
}

if (posts.length) {
  search.hidden = false;
  filterPosts();
  input.addEventListener('input', filterPosts);
  window.addEventListener('pageshow', filterPosts);
  empty.querySelector('button').addEventListener('click', () => {
    input.value = '';
    filterPosts();
    input.focus();
  });
}
