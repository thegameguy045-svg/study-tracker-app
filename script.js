const taskForm = document.getElementById('task-form');
const taskInput = document.getElementById('task-input');
const taskTime = document.getElementById('task-time');
const taskList = document.getElementById('task-list');
const installButton = document.getElementById('install-button');
const statusBanner = document.getElementById('status-banner');
const STORAGE_KEY = 'study-tracker-tasks';

let tasks = [];
let deferredPrompt = null;
let statusTimer = null;
const reminderTimers = new Map();

const isNativeApp = () => typeof Capacitor !== 'undefined' && typeof Capacitor.isNativePlatform === 'function' && Capacitor.isNativePlatform();
const localNotifications = () => typeof Capacitor !== 'undefined' && Capacitor.Plugins?.LocalNotifications ? Capacitor.Plugins.LocalNotifications : null;

async function requestNativeNotificationPermission() {
  const plugin = localNotifications();
  if (!plugin) return false;
  try {
    const permissions = await plugin.requestPermissions();
    const granted = permissions.display === 'granted' || permissions.show === 'granted';
    if (granted) {
      showStatus('Native notifications enabled on mobile.', 'success');
    } else {
      showStatus('Native notifications were not enabled.', 'warning');
    }
    return granted;
  } catch {
    showStatus('Unable to request native notification permission.', 'warning');
    return false;
  }
}

async function scheduleNativeNotification(task) {
  const plugin = localNotifications();
  if (!plugin || !task.dueTime || task.completed) return;
  const notifyId = Math.abs(Number(task.id)) % 1000000;
  task.notificationId = notifyId;
  try {
    await plugin.schedule({
      notifications: [
        {
          id: notifyId,
          title: 'Study Reminder',
          body: task.text,
          schedule: { at: new Date(task.dueTime) },
          extra: { taskId: task.id },
        },
      ],
    });
  } catch {
    // ignore native schedule failures
  }
}

async function cancelNativeNotification(task) {
  const plugin = localNotifications();
  if (!plugin || !task?.notificationId) return;
  try {
    await plugin.cancel({ notifications: [{ id: task.notificationId }] });
  } catch {
    // ignore cancel failures
  }
}

function showStatus(message, variant = 'info') {
  if (!statusBanner) return;
  statusBanner.textContent = message;
  statusBanner.className = 'status-banner';
  if (variant === 'success') {
    statusBanner.classList.add('success');
  } else if (variant === 'warning') {
    statusBanner.classList.add('warning');
  }
  statusBanner.classList.remove('hidden');
  clearTimeout(statusTimer);
  statusTimer = window.setTimeout(() => {
    if (statusBanner) statusBanner.classList.add('hidden');
  }, 6000);
}

function hideStatus() {
  if (!statusBanner) return;
  statusBanner.classList.add('hidden');
  clearTimeout(statusTimer);
}

function loadTasks() {
  const stored = localStorage.getItem(STORAGE_KEY);
  if (!stored) return [];
  try {
    const parsed = JSON.parse(stored);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveTasks() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(tasks));
}

function formatReminderTime(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function requestNotificationPermission() {
  if (!('Notification' in window)) {
    showStatus('Notifications are not supported in this browser.', 'warning');
    return Promise.resolve(false);
  }
  if (Notification.permission === 'granted') {
    return Promise.resolve(true);
  }
  if (Notification.permission === 'denied') {
    showStatus('Notifications are blocked. Enable them in browser settings for reminders.', 'warning');
    return Promise.resolve(false);
  }
  return Notification.requestPermission().then(permission => {
    if (permission === 'granted') {
      showStatus('Notifications enabled. Your reminders will appear on time.', 'success');
      return true;
    }
    showStatus('Notifications were not enabled. Reminders will still work visually.', 'warning');
    return false;
  });
}

function playReminderTone() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const oscillator = ctx.createOscillator();
    const gain = ctx.createGain();
    oscillator.type = 'sine';
    oscillator.frequency.value = 440;
    gain.gain.value = 0.08;
    oscillator.connect(gain);
    gain.connect(ctx.destination);
    oscillator.start();
    oscillator.stop(ctx.currentTime + 0.25);
    oscillator.onended = () => ctx.close();
  } catch {
    // ignore audio failures
  }
}

function showReminderNotification(task) {
  if (!('Notification' in window)) return false;
  if (Notification.permission !== 'granted') return false;
  new Notification('Study Reminder', {
    body: task.text + (task.dueTime ? `
 scheduled for ${formatReminderTime(task.dueTime)}` : ''),
    silent: true,
  });
  return true;
}

function triggerReminder(task, listItem) {
  listItem.classList.add('due');
  playReminderTone();
  if (!showReminderNotification(task)) {
    listItem.animate(
      [
        { transform: 'scale(1)', backgroundColor: 'rgba(16, 22, 53, 0.88)' },
        { transform: 'scale(1.02)', backgroundColor: 'rgba(25, 36, 86, 0.96)' },
        { transform: 'scale(1)', backgroundColor: 'rgba(16, 22, 53, 0.88)' },
      ],
      { duration: 700, easing: 'ease-out' }
    );
  }
}

function scheduleReminder(task, listItem) {
  if (!task.dueTime || task.completed) {
    if (isNativeApp()) cancelNativeNotification(task);
    return;
  }
  if (isNativeApp()) scheduleNativeNotification(task);
  const target = new Date(task.dueTime).getTime();
  const delay = Math.max(target - Date.now(), 0);
  if (delay === 0) {
    triggerReminder(task, listItem);
    return;
  }
  if (reminderTimers.has(task.id)) {
    clearTimeout(reminderTimers.get(task.id));
  }
  const timer = window.setTimeout(() => {
    triggerReminder(task, listItem);
    reminderTimers.delete(task.id);
  }, delay);
  reminderTimers.set(task.id, timer);
}

function cancelReminder(taskId) {
  if (!reminderTimers.has(taskId)) return;
  clearTimeout(reminderTimers.get(taskId));
  reminderTimers.delete(taskId);
}

function createTaskItem(task) {
  const listItem = document.createElement('li');
  listItem.className = 'task-item';
  listItem.dataset.taskId = task.id;
  if (task.completed) listItem.classList.add('completed');

  const checkbox = document.createElement('button');
  checkbox.type = 'button';
  checkbox.className = 'task-checkbox';
  checkbox.setAttribute('aria-label', 'Mark task completed');
  checkbox.setAttribute('aria-pressed', task.completed.toString());
  checkbox.addEventListener('click', () => {
    task.completed = !task.completed;
    if (task.completed) {
      listItem.classList.add('completed');
      cancelReminder(task.id);
      if (isNativeApp()) cancelNativeNotification(task);
    } else {
      listItem.classList.remove('completed');
      scheduleReminder(task, listItem);
      if (isNativeApp()) scheduleNativeNotification(task);
    }
    saveTasks();
  });
  if (task.completed) checkbox.classList.add('checked');

  const taskInfo = document.createElement('div');
  taskInfo.className = 'task-info';

  const taskText = document.createElement('p');
  taskText.className = 'task-text';
  taskText.textContent = task.text;

  taskInfo.appendChild(taskText);

  if (task.dueTime) {
    const taskMeta = document.createElement('div');
    taskMeta.className = 'task-meta';

    const dueLabel = document.createElement('span');
    dueLabel.textContent = 'Reminder';

    const timeTag = document.createElement('time');
    timeTag.className = 'task-time';
    timeTag.textContent = formatReminderTime(task.dueTime);

    taskMeta.append(dueLabel, timeTag);
    taskInfo.appendChild(taskMeta);
  }

  const deleteButton = document.createElement('button');
  deleteButton.className = 'delete-button';
  deleteButton.type = 'button';
  deleteButton.textContent = 'Delete';
  deleteButton.addEventListener('click', () => {
    listItem.classList.add('removing');
    listItem.addEventListener('animationend', () => {
      tasks = tasks.filter(current => current.id !== task.id);
      cancelReminder(task.id);
      if (isNativeApp()) cancelNativeNotification(task);
      saveTasks();
      listItem.remove();
    }, { once: true });
  });

  listItem.append(checkbox, taskInfo, deleteButton);
  scheduleReminder(task, listItem);
  return listItem;
}

function renderTasks() {
  taskList.innerHTML = '';
  tasks.slice().reverse().forEach(task => {
    taskList.prepend(createTaskItem(task));
  });
}

async function initReminders() {
  const hasPending = tasks.some(task => task.dueTime && !task.completed && new Date(task.dueTime) > new Date());
  if (!hasPending) return;
  if (isNativeApp()) {
    await requestNativeNotificationPermission();
  } else {
    await requestNotificationPermission();
  }
}

window.addEventListener('beforeinstallprompt', event => {
  event.preventDefault();
  deferredPrompt = event;
  if (installButton) {
    installButton.classList.remove('hidden');
    showStatus('Install Study Tracker for a cleaner app-like experience.', 'success');
  }
});

if (installButton) {
  installButton.addEventListener('click', async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    const choiceResult = await deferredPrompt.userChoice;
    if (choiceResult.outcome === 'accepted') {
      showStatus('Study Tracker installation started.', 'success');
    } else {
      showStatus('Installation canceled. You can install later from the browser menu.', 'warning');
    }
    deferredPrompt = null;
    installButton.classList.add('hidden');
  });
}

taskForm.addEventListener('submit', async event => {
  event.preventDefault();
  const taskText = taskInput.value.trim();
  const dueTime = taskTime.value || null;

  if (!taskText) {
    taskInput.focus();
    return;
  }

  if (dueTime) {
    if (isNativeApp()) {
      await requestNativeNotificationPermission();
    } else if ('Notification' in window && Notification.permission === 'default') {
      await requestNotificationPermission();
    }
  }
  if (dueTime && 'Notification' in window && Notification.permission === 'denied') {
    showStatus('Reminder saved, but notifications are blocked. Allow them in browser settings.', 'warning');
  }

  const newTask = {
    id: Date.now().toString(),
    text: taskText,
    dueTime,
    completed: false,
  };

  tasks.unshift(newTask);
  saveTasks();
  renderTasks();
  taskInput.value = '';
  taskTime.value = '';
  taskInput.focus();
});

taskInput.addEventListener('input', () => {
  taskInput.style.opacity = taskInput.value.trim() ? '1' : '0.95';
});

window.addEventListener('load', () => {
  taskTime.min = new Date().toISOString().slice(0, 16);
  tasks = loadTasks();
  renderTasks();
  initReminders();

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('service-worker.js').catch(() => {
      // service worker registration failed or is unsupported
    });
  }
});
