#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""
Скрипт для публикации Docker образа на Docker Hub
"""
import os
import subprocess
import sys
import re
import time
import socket
from pathlib import Path
from datetime import datetime

# Изменяем рабочую директорию на корень проекта (на уровень выше scripts/)
PROJECT_ROOT = Path(__file__).parent.parent
os.chdir(PROJECT_ROOT)

def run_command(cmd, check=True):
    """Выполняет команду и выводит результат"""
    print(f"\n{'='*60}")
    print(f"Выполняется: {cmd}")
    print(f"{'='*60}\n")
    
    result = subprocess.run(
        cmd,
        shell=True,
        check=check,
        capture_output=False,
        cwd=PROJECT_ROOT
    )
    
    if result.returncode != 0 and check:
        print(f"\n❌ Ошибка при выполнении команды: {cmd}")
        sys.exit(1)
    
    return result.returncode == 0

def run_command_with_result(cmd):
    """Выполняет команду и возвращает (ok, completed_process)."""
    print(f"\n{'='*60}")
    print(f"Выполняется: {cmd}")
    print(f"{'='*60}\n")
    result = subprocess.run(
        cmd,
        shell=True,
        check=False,
        capture_output=True,
        text=True,
        encoding='utf-8',
        errors='replace',
        cwd=PROJECT_ROOT
    )
    if result.stdout:
        print(result.stdout, end='' if result.stdout.endswith('\n') else '\n')
    if result.stderr:
        print(result.stderr, end='' if result.stderr.endswith('\n') else '\n')
    return result.returncode == 0, result

def normalize_docker_name(name):
    """
    Нормализует имя для Docker (только строчные буквы, дефисы, подчеркивания, точки)
    Docker требует, чтобы имена репозиториев были в нижнем регистре
    """
    if not name:
        return name
    
    # Преобразуем в нижний регистр
    normalized = name.lower()
    
    # Заменяем недопустимые символы на дефисы
    # Оставляем только буквы, цифры, дефисы, подчеркивания и точки
    normalized = re.sub(r'[^a-z0-9._-]', '-', normalized)
    # Убираем множественные дефисы
    normalized = re.sub(r'-+', '-', normalized)
    # Убираем дефисы в начале и конце
    normalized = normalized.strip('-')
    
    return normalized

def get_git_tag():
    """Пытается получить последний git тег"""
    try:
        result = subprocess.run(
            ['git', 'describe', '--tags', '--abbrev=0'],
            capture_output=True,
            text=True,
            check=False,
            cwd=PROJECT_ROOT
        )
        if result.returncode == 0:
            tag = result.stdout.strip()
            # Убираем префикс 'v' если есть
            if tag.startswith('v'):
                tag = tag[1:]
            return tag
    except:
        pass
    return None

def get_version_from_file():
    """Пытается получить версию из файла VERSION или __version__"""
    # Проверяем файл VERSION
    version_file = PROJECT_ROOT / 'VERSION'
    if version_file.exists():
        try:
            version = version_file.read_text(encoding='utf-8').strip()
            if version:
                return version
        except:
            pass
    
    # Проверяем __version__ в main.py
    try:
        main_file = PROJECT_ROOT / 'main.py'
        if main_file.exists():
            content = main_file.read_text(encoding='utf-8')
            match = re.search(r'__version__\s*=\s*["\']([^"\']+)["\']', content)
            if match:
                return match.group(1)
    except:
        pass
    
    return None

def generate_auto_tag():
    """
    Автоматически генерирует тег для Docker образа
    Приоритет:
    1. Git тег (если есть)
    2. Версия из файла + дата (если есть версия)
    3. Дата/время в формате YYYYMMDD-HHMMSS
    """
    # Пытаемся получить git тег
    git_tag = get_git_tag()
    if git_tag:
        print(f"📌 Найден git тег: {git_tag}")
        return git_tag
    
    # Пытаемся получить версию из файла
    version = get_version_from_file()
    if version:
        # Используем версию + дату
        date_str = datetime.now().strftime('%Y%m%d')
        auto_tag = f"{version}-{date_str}"
        print(f"📌 Используется версия из файла: {version}")
        return auto_tag
    
    # Генерируем тег на основе даты/времени
    auto_tag = datetime.now().strftime('%Y%m%d-%H%M%S')
    print(f"📌 Автоматически сгенерирован тег на основе даты/времени: {auto_tag}")
    return auto_tag

def get_docker_info():
    """Получает информацию о Docker Hub из переменных окружения или использует значения по умолчанию"""
    # Используем имя пользователя по умолчанию или из переменной окружения
    docker_username = os.getenv('DOCKER_USERNAME', 'avardous')
    docker_repo = os.getenv('DOCKER_REPO', 'comp_site_analyz')
    
    # Автоматически генерируем тег, если не задан в переменных окружения
    docker_tag = os.getenv('DOCKER_TAG')
    if not docker_tag:
        print("\n🏷️  Генерация тега...")
        docker_tag = generate_auto_tag()
    else:
        print(f"🏷️  Используется тег из переменной окружения: {docker_tag}")
    
    # Показываем используемое имя пользователя
    if os.getenv('DOCKER_USERNAME'):
        print(f"👤 Используется имя пользователя из переменной окружения: {docker_username}")
    else:
        print(f"👤 Используется имя пользователя по умолчанию: {docker_username}")
    
    # Нормализуем username
    original_username = docker_username
    docker_username = normalize_docker_name(docker_username)
    if docker_username != original_username:
        print(f"⚠️  Имя пользователя нормализовано: {original_username} → {docker_username}")
    
    # Нормализуем имя репозитория
    original_repo = docker_repo
    docker_repo = normalize_docker_name(docker_repo)
    if docker_repo != original_repo:
        print(f"⚠️  Имя репозитория нормализовано: {original_repo} → {docker_repo}")
    
    return docker_username, docker_repo, docker_tag

def docker_login_with_prompt(docker_username):
    """Интерактивный логин в Docker Hub."""
    print("\n🔐 Вход в Docker Hub...")
    print("Введите ваш Docker Hub пароль (или токен доступа):")
    return run_command(f"docker login -u {docker_username}")

def _can_resolve_host(hostname):
    """Проверяет, резолвится ли hostname через системный DNS."""
    try:
        socket.getaddrinfo(hostname, 443)
        return True
    except socket.gaierror:
        return False
    except Exception:
        return False

def dockerhub_preflight():
    """Preflight-проверка сетевой доступности Docker Hub до push."""
    print("\n🌐 Preflight: проверка DNS Docker Hub...")
    hosts = ["registry-1.docker.io", "auth.docker.io", "index.docker.io"]
    failed = [h for h in hosts if not _can_resolve_host(h)]
    if failed:
        print("❌ DNS проблема: не удалось разрешить:")
        for h in failed:
            print(f"   - {h}")
        print("💡 Что сделать:")
        print("   1) ipconfig /flushdns")
        print("   2) Перезапустить Docker Desktop")
        print("   3) Настроить DNS в Docker Engine: 1.1.1.1, 8.8.8.8")
        print("   4) Проверить VPN/прокси/антивирусный HTTPS-фильтр")
        return False
    print("✅ DNS Docker Hub доступен")
    return True

def image_exists(image_name):
    """Проверяет, есть ли образ с указанным тегом локально."""
    result = subprocess.run(
        ['docker', 'image', 'inspect', image_name],
        capture_output=True,
        text=True,
        encoding='utf-8',
        errors='replace',
        cwd=PROJECT_ROOT,
    )
    return result.returncode == 0


def get_image_id(image_name):
    """Docker Image ID для тега (одинаковый у :latest и :дата на одном образе)."""
    result = subprocess.run(
        ['docker', 'image', 'inspect', image_name, '--format', '{{.Id}}'],
        capture_output=True,
        text=True,
        encoding='utf-8',
        errors='replace',
        cwd=PROJECT_ROOT,
    )
    if result.returncode != 0:
        return None
    value = (result.stdout or '').strip()
    return value or None


def get_local_tags_for_image_id(docker_username, docker_repo, image_id):
    """Все локальные теги репозитория, указывающие на тот же Image ID."""
    if not image_id:
        return []
    result = subprocess.run(
        [
            'docker', 'images', f'{docker_username}/{docker_repo}',
            '--no-trunc', '--format', '{{.Repository}}:{{.Tag}}\t{{.ID}}',
        ],
        capture_output=True,
        text=True,
        encoding='utf-8',
        errors='replace',
        cwd=PROJECT_ROOT,
    )
    tags = []
    for ln in (result.stdout or '').splitlines():
        parts = ln.split('\t', 1)
        if len(parts) != 2:
            continue
        name, iid = parts[0].strip(), parts[1].strip()
        if not name or name.endswith(':<none>'):
            continue
        if iid == image_id:
            tags.append(name)
    return tags


def prefer_primary_tag(full_refs, last_ref=None):
    """
    Какой тег пушить, если на один образ несколько меток.
    Предпочитаем тег с датой/версией, не :latest.
    """
    if not full_refs:
        return None
    if last_ref and last_ref in full_refs:
        return last_ref
    dated = [r for r in full_refs if not r.endswith(':latest')]
    if dated:
        return dated[0]
    return full_refs[0]


def dedupe_refs_by_image_id(docker_username, docker_repo, refs):
    """Оставляет один пункт на образ (несколько тегов — одна строка в меню)."""
    unique = []
    seen_ids = set()
    for ref in refs:
        iid = get_image_id(ref)
        if iid:
            if iid in seen_ids:
                continue
            seen_ids.add(iid)
            all_tags = get_local_tags_for_image_id(docker_username, docker_repo, iid)
            primary = prefer_primary_tag(all_tags or [ref], last_ref=ref)
        elif ref in unique:
            continue
        else:
            primary = ref
        unique.append(primary)
    return unique


def format_tags_label(docker_username, docker_repo, primary_ref):
    """Подпись «теги: a, b» для меню push-only."""
    iid = get_image_id(primary_ref)
    all_refs = get_local_tags_for_image_id(docker_username, docker_repo, iid) if iid else [primary_ref]
    if len(all_refs) <= 1:
        return ''
    short = []
    for r in all_refs:
        tag = r.split(':', 1)[-1] if ':' in r else r
        short.append(tag)
    return f" (теги на Docker Hub: {', '.join(short)})"

def list_local_repo_tags(docker_username, docker_repo):
    """Печатает локальные теги репозитория (для диагностики)."""
    prefix = f"{docker_username}/{docker_repo}:"
    result = subprocess.run(
        ['docker', 'images', f'{docker_username}/{docker_repo}',
         '--format', '{{.Repository}}:{{.Tag}}\t{{.ID}}\t{{.CreatedSince}}'],
        capture_output=True,
        text=True,
        encoding='utf-8',
        errors='replace',
        cwd=PROJECT_ROOT,
    )
    lines = [ln for ln in (result.stdout or '').splitlines() if ln.strip()]
    if not lines:
        print(f"   (локально нет образов {prefix}*)")
        return
    print("   Локальные теги:")
    for ln in lines:
        print(f"   - {ln}")

def ensure_image_ready(image_name, image_name_latest, docker_username, docker_repo):
    """После сборки убеждаемся, что теги реально есть локально."""
    missing = []
    if not image_exists(image_name):
        missing.append(image_name)
    if image_name_latest != image_name and not image_exists(image_name_latest):
        missing.append(image_name_latest)
    if not missing:
        print(f"✅ Локальные теги на месте: {image_name}")
        if image_name_latest != image_name:
            print(f"✅ Локальные теги на месте: {image_name_latest}")
        return True

    print("❌ Сборка завершилась, но локального образа с нужным тегом нет:")
    for name in missing:
        print(f"   - {name}")
    list_local_repo_tags(docker_username, docker_repo)
    print("💡 Возможные причины:")
    print("   1) Сборка на самом деле не завершилась успешно")
    print("   2) Docker Desktop перезапускался и потерял незакоммиченные слои")
    print("   3) Образ собрался в другом Docker context")
    print("   Повторите: scripts\\push_dockerhub.bat (дождаться конца сборки без ошибок)")
    return False

def should_retry_push(stderr_text):
    """Определяет, стоит ли повторять push (сетевые/временные ошибки реестра)."""
    s = (stderr_text or "").lower()
    # Локальный тег отсутствует — ретраи бесполезны
    if "tag does not exist" in s or "an image does not exist locally" in s:
        return False
    retry_markers = [
        "unexpected status from put request",
        "failed commit on ref",
        "400 bad request",
        "500 internal server error",
        "502 bad gateway",
        "503 service unavailable",
        "504 gateway timeout",
        "tls handshake timeout",
        "i/o timeout",
        "connection reset by peer",
        "eof",
        "context deadline exceeded",
        "toomanyrequests",
        "429",
    ]
    return any(m in s for m in retry_markers)

LAST_IMAGE_FILE = PROJECT_ROOT / '.last_docker_image'


def save_last_image(image_name):
    """Запоминает последний успешно собранный локальный образ."""
    try:
        LAST_IMAGE_FILE.write_text(image_name.strip() + '\n', encoding='utf-8')
    except Exception as e:
        print(f"⚠️  Не удалось сохранить {LAST_IMAGE_FILE.name}: {e}")


def read_last_image():
    """Читает последний успешно собранный образ (если файл есть)."""
    try:
        if LAST_IMAGE_FILE.exists():
            value = LAST_IMAGE_FILE.read_text(encoding='utf-8').strip()
            if value:
                return value
    except Exception:
        pass
    return None


def get_local_repo_images(docker_username, docker_repo):
    """Список локальных тегов репозитория (новые сверху)."""
    result = subprocess.run(
        [
            'docker', 'images', f'{docker_username}/{docker_repo}',
            '--format', '{{.Repository}}:{{.Tag}}',
        ],
        capture_output=True,
        text=True,
        encoding='utf-8',
        errors='replace',
        cwd=PROJECT_ROOT,
    )
    tags = []
    for ln in (result.stdout or '').splitlines():
        name = ln.strip()
        if name and not name.endswith(':<none>'):
            tags.append(name)
    return tags


# Образ считается «свежим» для авто-режима, если собран не раньше этого порога
FRESH_IMAGE_MAX_AGE_HOURS = int(os.getenv('DOCKER_FRESH_HOURS', '72'))


def choose_publish_mode():
    """
    Режим работы:
    1 — собрать и опубликовать
    2 — только опубликовать уже собранный локальный образ
    3 — автоматически выбрать 1 или 2 по наличию свежего локального образа
    """
    env_mode = (os.getenv('DOCKER_PUBLISH_MODE') or '').strip().lower()
    if env_mode in ('1', 'build', 'build-push', 'full'):
        return 'build-push'
    if env_mode in ('2', 'push', 'push-only'):
        return 'push-only'
    if env_mode in ('3', 'auto', 'detect'):
        return 'auto'

    print("\nРежим публикации:")
    print("  1) Собрать образ и опубликовать (полная сборка, дольше)")
    print("  2) Только опубликовать уже собранный локальный образ (без пересборки)")
    print("  3) Авто: скрипт сам проверит, есть ли свежий локальный образ")
    print(f"     (свежий = из последней сборки скрипта или младше {FRESH_IMAGE_MAX_AGE_HOURS} ч.)")
    choice = input("Выбор [1/2/3] (по умолчанию 3): ").strip() or '3'
    if choice == '1':
        return 'build-push'
    if choice == '2':
        return 'push-only'
    return 'auto'


def get_image_age_hours(image_name):
    """Возраст локального образа в часах (по Created), или None."""
    result = subprocess.run(
        ['docker', 'image', 'inspect', image_name, '--format', '{{.Created}}'],
        capture_output=True,
        text=True,
        encoding='utf-8',
        errors='replace',
        cwd=PROJECT_ROOT,
    )
    if result.returncode != 0:
        return None
    created_raw = (result.stdout or '').strip()
    if not created_raw:
        return None
    try:
        # Docker: 2026-04-15T13:26:02.123456789Z → нормализуем к fromisoformat
        s = created_raw.replace('Z', '+00:00')
        m = re.match(
            r'^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(\.\d+)?([+-]\d{2}:\d{2})?$',
            s,
        )
        if not m:
            return None
        base, frac, tz = m.group(1), m.group(2) or '', m.group(3) or '+00:00'
        if frac:
            frac = '.' + (frac[1:] + '000000')[:6]
        created = datetime.fromisoformat(base + frac + tz)
        now = datetime.now(created.tzinfo)
        return max(0.0, (now - created).total_seconds() / 3600.0)
    except Exception:
        return None


def format_age_hours(hours):
    if hours is None:
        return "возраст неизвестен"
    if hours < 1:
        return f"{int(hours * 60)} мин. назад"
    if hours < 48:
        return f"{hours:.1f} ч. назад"
    return f"{hours / 24:.1f} сут. назад"


def collect_push_candidates(docker_username, docker_repo, preferred_tag=None):
    """Список кандидатов для push (порядок приоритета)."""
    last = read_last_image()
    candidates = []
    if last and image_exists(last):
        candidates.append(last)
    if preferred_tag:
        preferred = f"{docker_username}/{docker_repo}:{preferred_tag}"
        if image_exists(preferred) and preferred not in candidates:
            candidates.append(preferred)
    latest = f"{docker_username}/{docker_repo}:latest"
    if image_exists(latest) and latest not in candidates:
        candidates.append(latest)
    for img in get_local_repo_images(docker_username, docker_repo):
        if img not in candidates:
            candidates.append(img)
    candidates = dedupe_refs_by_image_id(docker_username, docker_repo, candidates)
    return candidates, last


def auto_detect_publish_mode(docker_username, docker_repo):
    """
    Решает: push-only или build-push.
    Возвращает (mode, image_name_or_None, tag_or_None, reason).
    """
    print("\n🔍 Авто-проверка локальных образов...")
    list_local_repo_tags(docker_username, docker_repo)

    last = read_last_image()
    if last:
        if image_exists(last):
            age = get_image_age_hours(last)
            reason = (
                f"найден файл {LAST_IMAGE_FILE.name} и образ на месте: {last} "
                f"({format_age_hours(age)})"
            )
            print(f"✅ {reason}")
            print("→ выбран режим 2: только опубликовать")
            tag = last.split(':', 1)[-1] if ':' in last else 'latest'
            return 'push-only', last, tag, reason
        print(f"⚠️  В {LAST_IMAGE_FILE.name} указан {last}, но локально его нет")

    candidates, _ = collect_push_candidates(docker_username, docker_repo)
    fresh = []
    for img in candidates:
        age = get_image_age_hours(img)
        if age is not None and age <= FRESH_IMAGE_MAX_AGE_HOURS:
            fresh.append((img, age))

    if fresh:
        # самый свежий
        fresh.sort(key=lambda x: x[1])
        img, age = fresh[0]
        reason = (
            f"есть свежий локальный образ {img} ({format_age_hours(age)}, "
            f"порог {FRESH_IMAGE_MAX_AGE_HOURS} ч.)"
        )
        print(f"✅ {reason}")
        print("→ выбран режим 2: только опубликовать")
        tag = img.split(':', 1)[-1] if ':' in img else 'latest'
        return 'push-only', img, tag, reason

    if candidates:
        # есть только старые
        ages = []
        for img in candidates[:5]:
            ages.append(f"{img} ({format_age_hours(get_image_age_hours(img))})")
        reason = (
            f"локальные образы есть, но все старше {FRESH_IMAGE_MAX_AGE_HOURS} ч.: "
            + "; ".join(ages)
        )
        print(f"ℹ️  {reason}")
        print("→ выбран режим 1: собрать и опубликовать")
        return 'build-push', None, None, reason

    reason = f"локально нет образов {docker_username}/{docker_repo}:*"
    print(f"ℹ️  {reason}")
    print("→ выбран режим 1: собрать и опубликовать")
    return 'build-push', None, None, reason


def auto_resolve_push_latest(docker_username, docker_repo, preferred_tag=None, auto_image=None):
    """
    Без вопросов: берёт последнюю/приоритетную локальную сборку
    и готовит к публикации тег :latest.
    Возвращает полное имя ...:latest или None.
    """
    image_name_latest = f"{docker_username}/{docker_repo}:latest"
    source = None

    if auto_image and image_exists(auto_image):
        source = auto_image
    else:
        candidates, _last = collect_push_candidates(
            docker_username, docker_repo, preferred_tag=preferred_tag
        )
        if not candidates:
            return None
        source = candidates[0]
        if len(candidates) > 1:
            print(
                "\nℹ️  Локально несколько сборок; без запроса берём приоритетную:"
                f" {source}"
            )
            for extra in candidates[1:4]:
                print(f"   (пропущено: {extra})")

    if source != image_name_latest:
        print(f"🏷️  Помечаю как {image_name_latest} (исходный тег: {source})")
        if not retag_as_latest(source, image_name_latest):
            print("❌ Не удалось проставить тег latest")
            return None

    tags_note = format_tags_label(docker_username, docker_repo, source)
    age = format_age_hours(get_image_age_hours(source))
    print(
        f"\n📦 Будет опубликован только тег latest: {image_name_latest}"
        f"\n   (сборка: {source}{tags_note}, {age})"
    )
    return image_name_latest


def retag_as_latest(image_name, image_name_latest):
    """Помечает образ также как :latest (если ещё не latest)."""
    if image_name == image_name_latest:
        return True
    return run_command(f"docker tag {image_name} {image_name_latest}", check=False)


def build_image(image_name, image_name_latest):
    """
    Собирает образ и загружает в локальный docker images (--load).
    Использует BuildKit-кэш, чтобы повторные сборки были быстрее.
    """
    print("\n🔨 Сборка Docker образа...")
    print("⏳ Первый прогон долгий (LibreOffice/Playwright). Повторные — заметно быстрее за счёт кэша.")
    print("ℹ️  --load обязателен для драйвера docker-container, иначе тега не будет локально.")

    cache_dir = PROJECT_ROOT / '.docker-cache'
    try:
        cache_dir.mkdir(exist_ok=True)
    except Exception:
        pass

    # Buildx + локальный кэш слоёв + загрузка в docker images
    build_cmd = (
        f"docker buildx build --load "
        f"--cache-from=type=local,src=.docker-cache "
        f"--cache-to=type=local,dest=.docker-cache,mode=max "
        f"-t {image_name} -t {image_name_latest} ."
    )
    if not run_command(build_cmd, check=False):
        print("⚠️  Сборка через buildx+cache не удалась, пробуем обычный docker build --load...")
        build_cmd = f"docker build --load -t {image_name} -t {image_name_latest} ."
        if not run_command(build_cmd):
            print("❌ Ошибка при сборке образа!")
            return False
    return True


def push_with_retries(image_name, retries=4, base_delay_sec=4):
    """Публикует docker image с ретраями и backoff."""
    if not image_exists(image_name):
        print(f"❌ Локально нет образа для push: {image_name}")
        print("💡 Сначала нужна успешная сборка (режим 1) или выберите другой локальный тег (режим 2).")
        return False

    for attempt in range(1, retries + 1):
        print(f"\n📤 Попытка push {attempt}/{retries}: {image_name}")
        ok, result = run_command_with_result(f"docker push {image_name}")
        if ok:
            print(f"✅ Push успешен: {image_name}")
            return True

        stderr_text = (result.stderr or "") + "\n" + (result.stdout or "")
        lowered = stderr_text.lower()
        if "tag does not exist" in lowered or "an image does not exist locally" in lowered:
            print(f"❌ Локальный тег отсутствует: {image_name}")
            print("💡 Push остановлен. Пересоберите образ и повторите публикацию.")
            return False
        if "no such host" in lowered or "lookup registry-1.docker.io" in lowered:
            print("❌ DNS ошибка: registry-1.docker.io не резолвится.")
            print("💡 Остановлено без ретраев, т.к. сеть недоступна.")
            print("   Выполните: ipconfig /flushdns, перезапустите Docker Desktop и повторите.")
            return False
        if attempt < retries and should_retry_push(stderr_text):
            delay = base_delay_sec * (2 ** (attempt - 1))
            print(f"⚠️ Временная ошибка реестра/сети. Повтор через {delay} сек...")
            time.sleep(delay)
            continue

        print(f"❌ Push не выполнен: {image_name}")
        if "unexpected status from put request" in stderr_text.lower() or "failed commit on ref" in stderr_text.lower():
            print("💡 Похоже на сбой commit upload-сессии в Docker Hub.")
            print("   Рекомендуется: docker logout && docker login, затем режим 2 (только publish).")
        return False
    return False


def do_login_and_push(docker_username, docker_repo, image_name_latest):
    """Общий хвост: login → preflight → push только тега :latest."""
    print("\n🔐 Вход в Docker Hub...")
    if not docker_login_with_prompt(docker_username):
        print("❌ Ошибка при входе в Docker Hub!")
        return False
    print("✅ Успешный вход в Docker Hub!")

    if not dockerhub_preflight():
        return False

    print("\n🔎 Проверка локального образа перед push...")
    if not image_exists(image_name_latest):
        print(f"❌ Нет локального образа: {image_name_latest}")
        list_local_repo_tags(docker_username, docker_repo)
        return False

    print("\n📤 Публикация на Docker Hub (тег latest)...")
    if not push_with_retries(image_name_latest, retries=4, base_delay_sec=4):
        print("❌ Ошибка при публикации образа!")
        print("💡 Образ локально сохранён. Повторите без пересборки: режим 2 или 3.")
        return False

    print("\n" + "=" * 60)
    print("✅ Публикация завершена успешно!")
    print("=" * 60)
    print(f"\n📦 Опубликованный образ:")
    print(f"   {image_name_latest}")
    print(f"\n🔗 https://hub.docker.com/r/{docker_username}/{docker_repo}")
    print(f"\n📝 Запуск:")
    print(f"   docker run -p 5000:5000 --env-file .env {image_name_latest}")
    print("\n" + "=" * 60)
    return True


def main():
    """Основная функция"""
    print("=" * 60)
    print("🚀 Публикация Docker образа на Docker Hub")
    print("=" * 60)

    if not run_command("docker --version", check=False):
        print("❌ Docker не установлен или не доступен!")
        print("Установите Docker: https://www.docker.com/get-started")
        sys.exit(1)

    mode = choose_publish_mode()
    docker_username = normalize_docker_name(os.getenv('DOCKER_USERNAME', 'avardous'))
    docker_repo = normalize_docker_name(os.getenv('DOCKER_REPO', 'comp_site_analyz'))
    auto_image = None

    if mode == 'auto':
        detected, auto_image, _auto_tag, _reason = auto_detect_publish_mode(
            docker_username, docker_repo
        )
        mode = detected

    if mode == 'push-only':
        # Для push-only новый timestamp-тег не нужен — берём уже собранный локальный образ
        print(f"👤 Docker Hub: {docker_username}/{docker_repo}")
        print("\n📦 Режим: только публикация (без сборки)")
        image_name_latest = auto_resolve_push_latest(
            docker_username,
            docker_repo,
            preferred_tag=os.getenv('DOCKER_TAG'),
            auto_image=auto_image,
        )
        if not image_name_latest:
            print("❌ Локально нет образов для публикации.")
            print("💡 Сначала выполните режим 1 (собрать и опубликовать), либо авто-режим 3.")
            sys.exit(1)
        if not do_login_and_push(docker_username, docker_repo, image_name_latest):
            sys.exit(1)
        return

    # Режим build + push
    docker_username, docker_repo, docker_tag = get_docker_info()
    image_name = f"{docker_username}/{docker_repo}:{docker_tag}"
    image_name_latest = f"{docker_username}/{docker_repo}:latest"
    print("\n📦 Режим: сборка и публикация")
    print(f"📦 Имя образа: {image_name}")
    print(f"📦 Имя образа (latest): {image_name_latest}")
    print(f"🏷️  Тег: {docker_tag}\n")

    confirm = input("Продолжить сборку и публикацию? (y/n): ").strip().lower()
    if confirm != 'y':
        print("❌ Отменено пользователем")
        sys.exit(0)

    if not build_image(image_name, image_name_latest):
        sys.exit(1)

    print("\n🔎 Проверка, что теги созданы локально...")
    if not ensure_image_ready(image_name, image_name_latest, docker_username, docker_repo):
        print("❌ Ошибка: нечего публиковать — локальный образ с нужным тегом отсутствует.")
        sys.exit(1)

    save_last_image(image_name)
    print(f"💾 Запомнен образ для повторного push: {LAST_IMAGE_FILE.name}")
    print("✅ Образ успешно собран!")

    image_name_latest = f"{docker_username}/{docker_repo}:latest"
    if not image_exists(image_name_latest):
        print(f"❌ Нет локального тега {image_name_latest} после сборки")
        sys.exit(1)
    print(f"\n📤 После сборки публикуем только {image_name_latest} (без отдельного тега с датой на Hub)")
    if not do_login_and_push(docker_username, docker_repo, image_name_latest):
        print("\n💡 Сборка уже готова локально. Чтобы не ждать снова:")
        print("   запустите скрипт ещё раз и выберите режим 2 или 3 (авто).")
        sys.exit(1)

if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        print("\n\n❌ Прервано пользователем")
        sys.exit(1)
    except Exception as e:
        print(f"\n❌ Неожиданная ошибка: {e}")
        sys.exit(1)

