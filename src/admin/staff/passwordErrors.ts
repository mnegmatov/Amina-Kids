export function passwordError(error: { code?: string; status?: number; name?: string }) {
  switch (error.code) {
    case 'otp_expired': return 'Ссылка уже использована, заменена или истекла. Если вы сохранили пароль, войдите с ним. Иначе попросите владельца выдать новую ссылку.';
    case 'same_password': return 'Этот пароль уже установлен. Войдите с ним или укажите другой пароль здесь.';
    case 'weak_password': return 'Пароль слишком простой. Используйте минимум 12 символов, буквы разного регистра, цифры и спецсимволы.';
    case 'user_banned': return 'Аккаунт заблокирован. Обратитесь к владельцу.';
    case 'insufficient_aal': return 'Требуется подтверждение через приложение-аутентификатор.';
    case 'session_expired':
    case 'session_not_found':
    case 'bad_jwt': return 'Сеанс завершён. Попросите владельца создать новую ссылку.';
    case 'validation_failed': return 'Проверьте полноту ссылки и требования к паролю.';
    case 'over_request_rate_limit': return 'Слишком много попыток. Подождите несколько минут.';
  }
  if (error.status === 429) return 'Слишком много попыток. Подождите несколько минут.';
  if (error.name === 'AuthRetryableFetchError' || error.name === 'TypeError') return 'Не удалось получить ответ. Проверьте соединение и попробуйте войти, если уже отправили пароль.';
  return 'Сервис не подтвердил операцию. Попробуйте позже или обратитесь к владельцу.';
}
