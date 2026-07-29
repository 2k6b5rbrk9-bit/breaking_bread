// Simple todo app using localStorage
const STORAGE_KEY = 'breaking_bread_todos_v1'
let todos = []

const $ = sel => document.querySelector(sel)
const $all = sel => Array.from(document.querySelectorAll(sel))

function save() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(todos))
}

function load() {
  try {
    todos = JSON.parse(localStorage.getItem(STORAGE_KEY)) || []
  } catch (e) {
    todos = []
  }
}

function addTodo(text) {
  todos.push({ id: Date.now().toString(), text: text.trim(), completed: false })
  save()
  render()
}

function removeTodo(id) {
  todos = todos.filter(t => t.id !== id)
  save()
  render()
}

function toggleTodo(id) {
  const t = todos.find(x => x.id === id)
  if (t) t.completed = !t.completed
  save()
  render()
}

function editTodo(id, newText) {
  const t = todos.find(x => x.id === id)
  if (t) t.text = newText.trim()
  save()
  render()
}

function clearAll() {
  todos = []
  save()
  render()
}

function render() {
  const list = $('#todo-list')
  const empty = $('#empty-message')
  list.innerHTML = ''

  const filter = $('#filter').value
  const hideCompleted = $('#hide-completed').checked

  let visible = todos.slice()
  if (filter === 'active') visible = visible.filter(t => !t.completed)
  if (filter === 'completed') visible = visible.filter(t => t.completed)
  if (hideCompleted) visible = visible.filter(t => !t.completed)

  if (visible.length === 0) {
    empty.style.display = 'block'
  } else {
    empty.style.display = 'none'
  }

  visible.forEach(t => {
    const li = document.createElement('li')
    li.className = 'todo-item' + (t.completed ? ' completed' : '')

    const cb = document.createElement('input')
    cb.type = 'checkbox'
    cb.checked = t.completed
    cb.addEventListener('change', () => toggleTodo(t.id))

    const text = document.createElement('div')
    text.className = 'text'
    text.textContent = t.text
    text.title = 'Double-click to edit'

    text.addEventListener('dblclick', () => startEdit(t, text))

    const editBtn = document.createElement('button')
    editBtn.textContent = '✏️'
    editBtn.title = 'Edit'
    editBtn.addEventListener('click', () => startEdit(t, text))

    const del = document.createElement('button')
    del.textContent = '🗑️'
    del.title = 'Delete'
    del.addEventListener('click', () => removeTodo(t.id))

    li.appendChild(cb)
    li.appendChild(text)
    li.appendChild(editBtn)
    li.appendChild(del)

    list.appendChild(li)
  })
}

function startEdit(todo, textNode) {
  const input = document.createElement('input')
  input.value = todo.text
  input.className = 'edit-input'
  textNode.replaceWith(input)
  input.focus()
  input.select()

  function finish() {
    const v = input.value.trim()
    if (v) editTodo(todo.id, v)
    else removeTodo(todo.id)
  }

  input.addEventListener('blur', finish)
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') input.blur()
    if (e.key === 'Escape') render()
  })
}

// wiring
window.addEventListener('DOMContentLoaded', () => {
  load()
  render()

  $('#todo-form').addEventListener('submit', (e) => {
    e.preventDefault()
    const v = $('#todo-input').value
    if (v && v.trim()) {
      addTodo(v)
      $('#todo-input').value = ''
      $('#todo-input').focus()
    }
  })

  $('#filter').addEventListener('change', render)
  $('#hide-completed').addEventListener('change', render)

  // keyboard shortcut: n focuses input
  window.addEventListener('keydown', (e) => {
    if (e.key.toLowerCase() === 'n' && e.target === document.body) {
      $('#todo-input').focus()
      e.preventDefault()
    }
  })

  // expose clear for debugging (not shown in UI)
  window._clearTodos = clearAll
})
