#!/bin/bash
# Скрипт для автоматического запуска приложения на VPS
# Включает настройку файрвола и запуск контейнера

set -e  # Остановка при ошибке

echo "============================================================"
echo "🚀 Запуск приложения Company Analyzer"
echo "============================================================"
echo ""

# Определяем директорию скрипта
SCRIPT_DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )" && pwd )"
PROJECT_ROOT="$(dirname "$SCRIPT_DIR")"

# Переходим в корень проекта
cd "$PROJECT_ROOT"

echo "📁 Рабочая директория: $PROJECT_ROOT"
echo ""

# Проверка наличия docker-compose
if ! command -v docker-compose &> /dev/null; then
    echo "❌ Ошибка: docker-compose не установлен"
    echo "   Установите: sudo apt-get install docker-compose"
    exit 1
fi

# Проверка наличия Docker
if ! command -v docker &> /dev/null; then
    echo "❌ Ошибка: Docker не установлен"
    echo "   Установите Docker: https://docs.docker.com/engine/install/ubuntu/"
    exit 1
fi

# Проверка наличия .env файла
if [ ! -f ".env" ]; then
    echo "⚠️  Файл .env не найден!"
    if [ -f "env.example" ]; then
        echo "📝 Создаю .env из env.example..."
        cp env.example .env
        echo "✅ Файл .env создан. Пожалуйста, отредактируйте его и укажите необходимые значения:"
        echo "   nano .env"
        echo ""
        echo "Минимально необходимые переменные:"
        echo "   OPENAI_API_KEY=your_key_here"
        echo "   OPENAI_API_BASE=https://api.proxyapi.ru/v1"
        echo ""
        read -p "Нажмите Enter после редактирования .env файла..."
    else
        echo "❌ Файл env.example не найден. Создайте .env вручную."
        exit 1
    fi
fi

# Настройка файрвола (требует sudo)
echo "🔥 Настройка файрвола..."
if [ "$EUID" -eq 0 ]; then
    # Если запущено с sudo, настраиваем файрвол напрямую
    bash "$SCRIPT_DIR/setup_firewall.sh"
else
    # Если без sudo, просим пользователя запустить с sudo
    echo "⚠️  Для настройки файрвола требуются права root"
    echo "   Запустите скрипт настройки файрвола:"
    echo "   sudo bash scripts/setup_firewall.sh"
    echo ""
    read -p "Продолжить без настройки файрвола? (y/n): " -n 1 -r
    echo ""
    if [[ ! $REPLY =~ ^[Yy]$ ]]; then
        echo "❌ Отменено пользователем"
        exit 1
    fi
fi

echo ""

# Остановка предыдущего контейнера (если запущен)
echo "🛑 Проверка запущенных контейнеров..."
if docker-compose -f scripts/docker-compose.prod.yml ps | grep -q "Up"; then
    echo "⚠️  Обнаружен запущенный контейнер. Останавливаю..."
    docker-compose -f scripts/docker-compose.prod.yml down
    echo "✅ Предыдущий контейнер остановлен"
else
    echo "✅ Запущенных контейнеров не обнаружено"
fi

echo ""

# Запуск контейнера
echo "🐳 Запуск Docker контейнера..."
docker-compose -f scripts/docker-compose.prod.yml up -d

echo ""

# Ожидание запуска контейнера
echo "⏳ Ожидание запуска контейнера (10 секунд)..."
sleep 10

# Проверка статуса
echo "📊 Проверка статуса контейнера..."
docker-compose -f scripts/docker-compose.prod.yml ps

echo ""

# Проверка доступности
echo "🔍 Проверка доступности приложения..."
if curl -s -o /dev/null -w "%{http_code}" http://localhost:5000 | grep -q "200\|301\|302"; then
    echo "✅ Приложение доступно локально"
else
    echo "⚠️  Приложение не отвечает локально. Проверьте логи:"
    echo "   docker-compose -f scripts/docker-compose.prod.yml logs"
fi

echo ""
echo "============================================================"
echo "✅ Запуск приложения завершен!"
echo "============================================================"
echo ""
echo "📊 Полезные команды:"
echo "   Просмотр логов:    docker-compose -f scripts/docker-compose.prod.yml logs -f"
echo "   Остановка:          docker-compose -f scripts/docker-compose.prod.yml down"
echo "   Статус:             docker-compose -f scripts/docker-compose.prod.yml ps"
echo ""
echo "🌐 Приложение доступно по адресу:"
echo "   Локально:  http://localhost:5000"
echo "   Извне:    http://45.133.245.186:5000"
echo ""


