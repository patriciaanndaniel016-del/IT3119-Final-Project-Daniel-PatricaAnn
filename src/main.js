import './style.css';
import { supabase } from './supabaseClient.js';

const $ = (id) => document.getElementById(id);

let rows = [];
let courses = [];
let departments = [];
let sessionVersion = 0;
let accessReady = false;

function say(message) {
  $('message').textContent = message;
}

function clearForm() {
  $('student-form').reset();
  $('student-id').value = '';
}

function clearData() {
  rows = [];
  courses = [];
  departments = [];

  $('list').replaceChildren();
  $('course').replaceChildren(
    new Option('Choose a course', '')
  );

  $('report').textContent = '';
  $('search').value = '';
  clearForm();
}

function render() {
  const term = $('search').value.trim().toLowerCase();

  $('list').replaceChildren();

  const visible = rows.filter((s) =>
    `${s.student_no} ${s.first_name} ${s.last_name}`
      .toLowerCase()
      .includes(term)
  );

  if (!visible.length) {
    const li = document.createElement('li');
    li.textContent = 'No matching records.';
    $('list').append(li);
    return;
  }

  for (const s of visible) {
    const course = courses.find(
      (c) => String(c.course_id) === String(s.course_id)
    );

    const department = departments.find(
      (d) =>
        String(d.department_id) ===
        String(course?.department_id)
    );

    const li = document.createElement('li');
    const details = document.createElement('span');

    details.textContent =
      `${s.student_no} | ${s.first_name} ${s.last_name}` +
      ` | Year ${s.year_level}` +
      ` | ${s.email}` +
      ` | ${course?.course_code ?? 'No course'}` +
      ` | ${department?.department_name ?? 'No department'}` +
      ` | Created: ${s.created_at}`;

    const edit = document.createElement('button');
    edit.type = 'button';
    edit.textContent = 'Edit';

    edit.onclick = () => {
      $('student-id').value = s.student_id;
      $('student-no').value = s.student_no;
      $('first-name').value = s.first_name;
      $('last-name').value = s.last_name;
      $('year').value = s.year_level;
      $('student-email').value = s.email;
      $('course').value = String(s.course_id);

      say('Editing record. Change a value, then Save student.');
      $('student-no').focus();
    };

    const remove = document.createElement('button');
    remove.type = 'button';
    remove.textContent = 'Delete';

    remove.onclick = async () => {
      if (!confirm(`Delete student ${s.student_no}?`)) {
        return;
      }

      const { data, error } = await supabase
        .from('students')
        .delete()
        .eq('student_id', s.student_id)
        .select('student_id');

      if (error) {
        return say(error.message);
      }

      if (!data || data.length === 0) {
        return say('Nothing deleted. Check operator access.');
      }

      await load();
      say('Student deleted successfully.');
    };

    li.append(details, edit, remove);
    $('list').append(li);
  }
}

async function load(version = sessionVersion) {
  if (!accessReady) return;

  say('Loading student records...');

  const results = await Promise.all([
    supabase
      .from('students')
      .select('*')
      .order('last_name'),

    supabase
      .from('courses')
      .select('*')
      .order('course_code'),

    supabase
      .from('departments')
      .select('*')
      .order('department_name')
  ]);

  if (version !== sessionVersion) return;

  const error = results.find((result) => result.error)?.error;

  if (error) {
    say(error.message);
    return;
  }

  rows = results[0].data ?? [];
  courses = results[1].data ?? [];
  departments = results[2].data ?? [];

  const selectedCourse = $('course').value;

  $('course').replaceChildren(
    new Option('Choose a course', '')
  );

  for (const c of courses) {
    const department = departments.find(
      (d) => String(d.department_id) === String(c.department_id)
    );

    const departmentName =
      department?.department_name ?? 'No department';

    $('course').add(
      new Option(
        `${c.course_code} - ${c.course_name} | ${departmentName}`,
        c.course_id
      )
    );
  }

  $('course').value = selectedCourse;

  render();

  say(`${rows.length} student record(s) loaded.`);
}

async function syncSession() {
  const version = ++sessionVersion;

  const { data, error } = await supabase.auth.getSession();

  if (version !== sessionVersion) return;

  accessReady = !!data.session && !error;

  $('app').hidden = !accessReady;
  $('login').hidden = accessReady;

  $('auth-message').textContent = error
    ? error.message
    : accessReady
      ? ''
      : 'Sign in to continue.';

  $('signed-in').textContent = accessReady
    ? `Signed in as ${data.session.user.email}`
    : '';

  clearData();

  if (accessReady) {
    await load(version);
  } else {
    say('');
  }
}

// Sign in
$('login').onsubmit = async (event) => {
  event.preventDefault();

  $('auth-message').textContent = 'Signing in...';

  const { error } = await supabase.auth.signInWithPassword({
    email: $('email').value.trim(),
    password: $('password').value
  });

  if (error) {
    $('auth-message').textContent = error.message;
    return;
  }

  $('password').value = '';
  await syncSession();
};

// Register
$('register').onclick = async () => {
  if (!$('login').reportValidity()) return;

  const password = $('password').value;

  if (password.length < 8) {
    $('auth-message').textContent =
      'Password must contain at least 8 characters.';
    return;
  }

  $('auth-message').textContent = 'Creating account...';

  const { data, error } = await supabase.auth.signUp({
    email: $('email').value.trim(),
    password,
    options: {
      emailRedirectTo: window.location.origin
    }
  });

  if (error) {
    $('auth-message').textContent = error.message;
    return;
  }

  $('password').value = '';

  $('auth-message').textContent = data.session
    ? 'Account created. You can now sign in.'
    : 'Account created. Check your email for confirmation. Ask the instructor to authorize your account before accessing records.';
};

// Sign out
$('logout').onclick = async () => {
  const { error } = await supabase.auth.signOut();

  if (error) {
    $('auth-message').textContent = error.message;
    return;
  }

  await syncSession();
};

// Save student
$('student-form').onsubmit = async (event) => {
  event.preventDefault();

  if (!accessReady) {
    return say('Sign in first.');
  }

  const selectedCourse = courses.find(
    (c) => String(c.course_id) === $('course').value
  );

  const record = {
    student_no: $('student-no').value.trim(),
    first_name: $('first-name').value.trim(),
    last_name: $('last-name').value.trim(),
    year_level: Number($('year').value),
    email: $('student-email').value.trim(),
    course_id: Number($('course').value)
  };

  if (
    !record.student_no ||
    !record.first_name ||
    !record.last_name ||
    !record.email ||
    !selectedCourse ||
    !Number.isInteger(record.year_level) ||
    record.year_level < 1 ||
    record.year_level > 4
  ) {
    return say('Complete all fields. Year must be 1 to 4.');
  }

  const id = $('student-id').value;

  say('Saving student...');

  const query = id
    ? supabase
        .from('students')
        .update(record)
        .eq('student_id', Number(id))
    : supabase
        .from('students')
        .insert(record);

  const { data, error } = await query.select('student_id');

  if (error) {
    return say(error.message);
  }

  if (!data || data.length === 0) {
    return say('Nothing saved. Check operator permissions.');
  }

  clearForm();

  await load();

  say('Student saved successfully.');
};

// Clear form
$('clear').onclick = () => {
  clearForm();
  say('Form cleared.');
};

// Refresh
$('refresh').onclick = () => load();

// Search
$('search').oninput = render;

// Course report
$('count').onclick = async () => {
  const courseId = $('course').value;

  if (!courseId) {
    $('report').textContent = 'Choose a course first.';
    return;
  }

  $('report').textContent = 'Counting students...';

  const { data, error } = await supabase.rpc(
    'count_students_by_course',
    {
      p_course_id: Number(courseId)
    }
  );

  $('report').textContent = error
    ? error.message
    : `Total students: ${data}`;
};

// Listen for authentication changes
supabase.auth.onAuthStateChange(() => {
  setTimeout(() => {
    syncSession().catch((error) => {
      say(error.message);
    });
  }, 0);
});

// Initial session check
syncSession().catch((error) => {
  $('auth-message').textContent = error.message;
});