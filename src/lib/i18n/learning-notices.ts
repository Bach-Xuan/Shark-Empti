export const learningNotices = {
  en: {
    roadmapSaveFailed: 'Could not save your progress on this device. Check browser storage and try again.',
    noReportFeedback: 'Quiz results are available. No AI comments are available for the selected attempts.',
    estimates: 'AI feedback and cognitive charts are unvalidated estimates, not diagnoses or verified measures of ability. Check important answers independently.',
    camera: 'Experimental on-device model estimate. This does not reliably establish attention or whether a person is present.',
    printLoading: 'Preparing the printable document and local math fonts…',
    printError: 'The printable document/fonts could not be prepared. Restore the connection and refresh before printing.',
  },
  vi: {
    roadmapSaveFailed: 'Không thể lưu tiến độ trên thiết bị này. Hãy kiểm tra bộ nhớ trình duyệt và thử lại.',
    noReportFeedback: 'Đã có kết quả bài làm. Chưa có nhận xét AI cho các bài đã chọn.',
    estimates: 'Phản hồi AI và biểu đồ năng lực là ước lượng chưa được kiểm định, không phải chẩn đoán hay thước đo năng lực đã xác nhận. Tự kiểm chứng câu trả lời quan trọng.',
    camera: 'Ước lượng thử nghiệm từ mô hình chạy trên thiết bị; không xác định đáng tin cậy sự chú ý hay có người hiện diện.',
    printLoading: 'Đang chuẩn bị bản in và phông chữ cho công thức toán…',
    printError: 'Chưa thể chuẩn bị bản in. Hãy kiểm tra kết nối và tải lại trang trước khi in.',
  },
} as const;

export function emptyReportMessage(totalAttempts: number, lang: 'en' | 'vi', noHistory: string) {
  return totalAttempts > 0 ? learningNotices[lang].noReportFeedback : noHistory;
}
