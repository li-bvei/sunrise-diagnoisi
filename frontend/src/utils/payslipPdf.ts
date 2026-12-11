/**
 * Renders an off-screen sheet to an A4 PDF. html2canvas and jsPDF are imported on demand, so they
 * are only downloaded when someone actually presses the button (they are ~400 kB together).
 * The page is rasterised rather than drawn with jsPDF's text API on purpose: the content is
 * Chinese/Japanese, and drawing text would mean embedding a multi-megabyte CJK font.
 */
export async function renderSheetToPdf(sheet: HTMLElement, title: string, brand: string): Promise<Blob> {
  const [{ default: html2canvas }, { jsPDF }] = await Promise.all([import('html2canvas'), import('jspdf')])
  document.body.append(sheet)
  try {
    // windowWidth: lay the sheet out as on a desktop, so a PDF made on a phone looks the same.
    const canvas = await html2canvas(sheet, { scale: 2, backgroundColor: '#ffffff', logging: false, windowWidth: 1200 })
    // compress:true matters — without it jsPDF embeds the PNG as raw pixels (~5 MB for one page).
    const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true })
    pdf.setProperties({ title, creator: brand })
    const pageWidth = pdf.internal.pageSize.getWidth()
    const pageHeight = pdf.internal.pageSize.getHeight()
    const imageHeight = (canvas.height * pageWidth) / canvas.width
    const image = canvas.toDataURL('image/png')
    if (imageHeight > pageHeight && imageHeight <= pageHeight * 1.25) {
      // Slightly too tall: shrink to one page rather than cut a table in half.
      const width = (pageWidth * pageHeight) / imageHeight
      pdf.addImage(image, 'PNG', (pageWidth - width) / 2, 0, width, pageHeight)
    } else {
      // Normally one page; the loop only guards against a very long document.
      let offset = 0
      do {
        if (offset > 0) pdf.addPage()
        pdf.addImage(image, 'PNG', 0, -offset, pageWidth, imageHeight)
        offset += pageHeight
      } while (offset < imageHeight)
    }
    return pdf.output('blob')
  } finally {
    sheet.remove()
  }
}
